// The glue between GitHub and the scanner: find the commit, download its code files, scan each one,
// and add everything up into one report.
//
// It's split into two steps so the API route can check for a saved report (by commit sha) BEFORE scanning:
//   1. resolveRepo(url)            → which exact commit to scan
//   2. scanRepo(target, folder)    → the full report for that commit
import { RequestError } from "octokit";
import {
  fetchFile,
  getLatestCommit,
  isRateLimitError,
  listCodeFiles,
  parseRepoUrl,
  toUserError,
  type CodeFileList,
  type RepoFile,
} from "./github";
import { mapLimit } from "./mapLimit";
import { RULE_BY_ID } from "./ruleMeta";
import { ScanError } from "./scanError";
import { scanFile, type Finding } from "./scanner";

// How many files we download at the same time (see lib/mapLimit.ts for why not all at once).
const DOWNLOAD_CONCURRENCY = 8;

// ---------- Types ----------

// The exact version of a repo we're going to scan.
export interface RepoTarget {
  owner: string;
  repo: string;
  branch: string;
  sha: string; // commit id; the same sha always means exactly the same code
}

// One scanned file that has at least one problem.
export interface FileReport {
  path: string;
  findings: Finding[];
}

// Why a file couldn't be scanned.
export type SkipReason = "parse-error" | "download-error";

// A file we tried but couldn't scan.
export interface SkippedFile {
  path: string;
  reason: SkipReason;
}

// How many findings of each kind.
export interface KindCounts {
  removed: number; // app crashes
  behavior: number; // silent bugs
}

// The numbers shown at the top of the report page.
export interface ScanSummary {
  totalFindings: number;
  byKind: KindCounts;
  byRule: Record<string, number>; // e.g. { R1: 2, C2: 1 }; rules with no findings are left out
  filesScanned: number; // files we read and parsed successfully
  filesWithFindings: number;
  filesSkipped: number;
}

// Everything the report page needs. This is also what gets saved to the database.
export interface ScanResult extends RepoTarget {
  folder: string; // "" means the whole repo
  files: FileReport[]; // only files with findings, sorted by path
  skipped: SkippedFile[];
  summary: ScanSummary;
  truncated: boolean; // true if the repo had more files than we scan (see MAX_FILES in lib/github.ts)
  durationMs: number; // how long the scan took
}

// What happened to ONE file during the scan.
// If it was scanned, `skipReason` is null. If it was skipped, `findings` is empty and `skipReason` says why.
interface FileOutcome {
  path: string;
  findings: Finding[];
  skipReason: SkipReason | null;
}

// ---------- Errors ----------

// Turns a GitHub error into a ScanError with the right HTTP status:
//   rate limit → 429 (try again later)
//   404        → repo not found
//   409        → empty repo (GitHub answers 409 when there are no commits)
//   anything else → 502 (GitHub had a problem, not the user)
const toScanError = (error: unknown): ScanError => {
  const message = toUserError(error);

  if (isRateLimitError(error)) {
    return new ScanError(message, 429);
  }
  if (error instanceof RequestError && error.status === 404) {
    return new ScanError(message, 404);
  }
  if (error instanceof RequestError && error.status === 409) {
    return new ScanError(message, 422);
  }
  return new ScanError(message, 502);
};

// ---------- Step 1: which commit? ----------

// Finds the latest commit on the repo's default branch.
// `url` must already be checked by lib/validation.ts.
export const resolveRepo = async (url: string): Promise<RepoTarget> => {
  const { owner, repo } = parseRepoUrl(url);

  try {
    const latestCommit = await getLatestCommit(owner, repo);
    return { owner, repo, branch: latestCommit.branch, sha: latestCommit.sha };
  } catch (error) {
    console.error("resolveRepo failed:", error); // full details stay in the server log
    throw toScanError(error);
  }
};

// ---------- Step 2: scan the commit (split into small helpers) ----------

// Gets the list of code files to scan, and stops early if there's nothing to scan.
const getFilesToScan = async (target: RepoTarget, folder: string | undefined): Promise<CodeFileList> => {
  let fileList: CodeFileList;
  try {
    fileList = await listCodeFiles(target.owner, target.repo, target.sha, folder);
  } catch (error) {
    console.error("listCodeFiles failed:", error);
    throw toScanError(error);
  }

  // Nothing to scan is almost always a typo in the folder, or a repo that isn't JavaScript.
  // We treat it as an error (422) instead of showing a "no problems found" report, which would be misleading.
  if (fileList.files.length === 0) {
    let where = "this repo";
    if (folder) {
      where = `the folder "${folder}" (folder names are case-sensitive)`;
    }
    throw new ScanError(`No JavaScript or TypeScript files found in ${where}.`, 422);
  }

  return fileList;
};

// Downloads one file and scans it.
// A file that fails is skipped (with a reason) instead of failing the whole scan,
// EXCEPT for a rate limit: then every file after it would fail too, so we stop everything.
const scanOneFile = async (target: RepoTarget, file: RepoFile): Promise<FileOutcome> => {
  // 1. Download the file's text.
  let code: string;
  try {
    code = await fetchFile(target.owner, target.repo, file.sha);
  } catch (error) {
    if (isRateLimitError(error)) {
      throw toScanError(error);
    }
    console.error(`Download failed for ${file.path}:`, error);
    return { path: file.path, findings: [], skipReason: "download-error" };
  }

  // 2. Scan it. scanFile throws when the code is too broken for Babel to read.
  try {
    const findings = scanFile(code, file.path);
    return { path: file.path, findings: findings, skipReason: null };
  } catch {
    return { path: file.path, findings: [], skipReason: "parse-error" };
  }
};

// Counts the findings for the summary cards at the top of the report.
const summarize = (files: FileReport[], filesScanned: number, filesSkipped: number): ScanSummary => {
  const byKind: KindCounts = { removed: 0, behavior: 0 };
  const byRule: Record<string, number> = {};
  let totalFindings = 0;

  for (const file of files) {
    for (const finding of file.findings) {
      totalFindings = totalFindings + 1;

      // Count per rule. The first time we see a rule, its count starts at 0.
      if (byRule[finding.ruleId] === undefined) {
        byRule[finding.ruleId] = 0;
      }
      byRule[finding.ruleId] = byRule[finding.ruleId] + 1;

      // Count per kind (crash or silent bug), using the rule's info from lib/ruleMeta.ts.
      const rule = RULE_BY_ID.get(finding.ruleId);
      if (rule && rule.kind === "removed") {
        byKind.removed = byKind.removed + 1;
      }
      if (rule && rule.kind === "behavior") {
        byKind.behavior = byKind.behavior + 1;
      }
    }
  }

  return {
    totalFindings: totalFindings,
    byKind: byKind,
    byRule: byRule,
    filesScanned: filesScanned,
    filesWithFindings: files.length,
    filesSkipped: filesSkipped,
  };
};

// Scans every code file of the commit (or of one folder) and builds the full report.
// `folder` is already cleaned by lib/validation.ts: undefined (whole repo) or like "src/".
export const scanRepo = async (target: RepoTarget, folder?: string): Promise<ScanResult> => {
  const startedAt = Date.now();

  // 1. Which files?
  const fileList = await getFilesToScan(target, folder);

  // 2. Download and scan them, 8 at a time.
  const outcomes = await mapLimit(fileList.files, DOWNLOAD_CONCURRENCY, (file) => scanOneFile(target, file));

  // 3. Sort each outcome into "files with problems" or "skipped files".
  //    Files that were scanned but had no problems aren't listed; they only count toward filesScanned.
  const filesWithFindings: FileReport[] = [];
  const skipped: SkippedFile[] = [];
  for (const outcome of outcomes) {
    if (outcome.skipReason !== null) {
      skipped.push({ path: outcome.path, reason: outcome.skipReason });
    } else if (outcome.findings.length > 0) {
      filesWithFindings.push({ path: outcome.path, findings: outcome.findings });
    }
  }

  // Alphabetical order, so the report is easy to read and the same every time.
  filesWithFindings.sort((a, b) => a.path.localeCompare(b.path));

  // 4. Build the report.
  const filesScanned = outcomes.length - skipped.length;
  let savedFolder = "";
  if (folder) {
    savedFolder = folder;
  }

  return {
    owner: target.owner,
    repo: target.repo,
    branch: target.branch,
    sha: target.sha,
    folder: savedFolder,
    files: filesWithFindings,
    skipped: skipped,
    summary: summarize(filesWithFindings, filesScanned, skipped.length),
    truncated: fileList.truncated,
    durationMs: Date.now() - startedAt,
  };
};
