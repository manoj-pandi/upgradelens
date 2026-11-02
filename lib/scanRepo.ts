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

const DOWNLOAD_CONCURRENCY = 8;

// ---------- Types ----------

export interface RepoTarget {
  owner: string;
  repo: string;
  branch: string;
  sha: string;
}

export interface FileReport {
  path: string;
  findings: Finding[];
}

export type SkipReason = "parse-error" | "download-error";

export interface SkippedFile {
  path: string;
  reason: SkipReason;
}

export interface KindCounts {
  removed: number;
  behavior: number;
}

export interface ScanSummary {
  totalFindings: number;
  byKind: KindCounts;
  byRule: Record<string, number>;
  filesScanned: number;
  filesWithFindings: number;
  filesSkipped: number;
}

export interface ScanResult extends RepoTarget {
  folder: string;
  files: FileReport[];
  skipped: SkippedFile[];
  summary: ScanSummary;
  truncated: boolean;
  durationMs: number;
}

interface FileOutcome {
  path: string;
  findings: Finding[];
  skipReason: SkipReason | null;
}

// ---------- Errors ----------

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

export const resolveRepo = async (url: string): Promise<RepoTarget> => {
  const { owner, repo } = parseRepoUrl(url);

  try {
    const latestCommit = await getLatestCommit(owner, repo);
    return { owner, repo, branch: latestCommit.branch, sha: latestCommit.sha };
  } catch (error) {
    console.error("resolveRepo failed:", error);
    throw toScanError(error);
  }
};

// ---------- Step 2: scan the commit (split into small helpers) ----------

const getFilesToScan = async (target: RepoTarget, folder: string | undefined): Promise<CodeFileList> => {
  let fileList: CodeFileList;
  try {
    fileList = await listCodeFiles(target.owner, target.repo, target.sha, folder);
  } catch (error) {
    console.error("listCodeFiles failed:", error);
    throw toScanError(error);
  }

  if (fileList.files.length === 0) {
    let where = "this repo";
    if (folder) {
      where = `the folder "${folder}" (folder names are case-sensitive)`;
    }
    throw new ScanError(`No JavaScript or TypeScript files found in ${where}.`, 422);
  }

  return fileList;
};

const scanOneFile = async (target: RepoTarget, file: RepoFile): Promise<FileOutcome> => {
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

  try {
    const findings = scanFile(code, file.path);
    return { path: file.path, findings: findings, skipReason: null };
  } catch {
    return { path: file.path, findings: [], skipReason: "parse-error" };
  }
};

const summarize = (files: FileReport[], filesScanned: number, filesSkipped: number): ScanSummary => {
  const byKind: KindCounts = { removed: 0, behavior: 0 };
  const byRule: Record<string, number> = {};
  let totalFindings = 0;

  for (const file of files) {
    for (const finding of file.findings) {
      totalFindings = totalFindings + 1;

      if (byRule[finding.ruleId] === undefined) {
        byRule[finding.ruleId] = 0;
      }
      byRule[finding.ruleId] = byRule[finding.ruleId] + 1;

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

export const scanRepo = async (target: RepoTarget, folder?: string): Promise<ScanResult> => {
  const startedAt = Date.now();

  const fileList = await getFilesToScan(target, folder);

  const outcomes = await mapLimit(fileList.files, DOWNLOAD_CONCURRENCY, (file) => scanOneFile(target, file));

  const filesWithFindings: FileReport[] = [];
  const skipped: SkippedFile[] = [];
  for (const outcome of outcomes) {
    if (outcome.skipReason !== null) {
      skipped.push({ path: outcome.path, reason: outcome.skipReason });
    } else if (outcome.findings.length > 0) {
      filesWithFindings.push({ path: outcome.path, findings: outcome.findings });
    }
  }

  filesWithFindings.sort((a, b) => a.path.localeCompare(b.path));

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
