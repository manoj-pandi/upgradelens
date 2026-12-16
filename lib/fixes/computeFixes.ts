import { fetchFileAtCommit, isRateLimitError } from "../github";
import { mapLimit } from "../mapLimit";
import type { SavedReport } from "../reports";
import type { Finding } from "../scanner";
import type { FileReport } from "../scanRepo";
import { applyFixes } from "./applyFixes";
import { createCombinedPatch, createFileDiff, getAddedCode, type ChangedFile } from "./patch";
import { isAutoFixable, whyNotAutoFixable } from "./safeRules";
import { getFindingKey, type FileFixes, type FixedFinding, type FixesResponse, type ReviewFinding } from "./types";

const DOWNLOAD_CONCURRENCY = 8;

export const FILE_UNAVAILABLE = "file too large or unavailable";

// What the API sends to the browser, plus the fixed file contents.
// The contents stay on the server: the PR flow commits them, the browser never gets them.
export interface ComputedFixes {
  response: FixesResponse;
  changedFiles: ChangedFile[];
}

interface FileOutcome {
  fixes: FileFixes;
  change: ChangedFile | null;
}

// A diff with only this one finding's change, so each card can show its own fix.
const describeOneFix = (path: string, content: string, finding: Finding): FixedFinding => {
  const single = applyFixes(content, [finding]);
  const diff = createFileDiff({ path: path, oldContent: content, newContent: single.newContent });
  return { key: getFindingKey(finding), diff: diff, fixedCode: getAddedCode(diff) };
};

const allNeedReview = (file: FileReport, reason?: string): FileOutcome => {
  const skipped: ReviewFinding[] = file.findings.map((finding) => ({
    key: getFindingKey(finding),
    reason: reason ?? whyNotAutoFixable(finding) ?? FILE_UNAVAILABLE,
  }));
  return { fixes: { path: file.path, diff: "", appliedCount: 0, applied: [], skipped: skipped }, change: null };
};

const fixOneFile = async (report: SavedReport, file: FileReport): Promise<FileOutcome> => {
  // Files without a safe finding are never downloaded: nothing in them will change.
  if (!file.findings.some(isAutoFixable)) {
    return allNeedReview(file);
  }

  // Always read the file again from GitHub at the scanned commit. We never use
  // code sent by the browser, and the commit can't have changed since the scan.
  let content: string;
  try {
    content = await fetchFileAtCommit(report.owner, report.repo, report.sha, file.path);
  } catch (error) {
    if (isRateLimitError(error)) throw error;
    console.error(`Couldn't read ${file.path} for fixing:`, error instanceof Error ? error.message : error);
    return allNeedReview(file, FILE_UNAVAILABLE);
  }

  const result = applyFixes(content, file.findings);
  const change: ChangedFile = { path: file.path, oldContent: content, newContent: result.newContent };

  return {
    fixes: {
      path: file.path,
      diff: createFileDiff(change),
      appliedCount: result.applied.length,
      applied: result.applied.map((finding) => describeOneFix(file.path, content, finding)),
      skipped: result.skipped.map((item) => ({ key: getFindingKey(item.finding), reason: item.reason })),
    },
    change: result.applied.length > 0 ? change : null,
  };
};

export const computeFixes = async (report: SavedReport): Promise<ComputedFixes> => {
  const outcomes = await mapLimit(report.files, DOWNLOAD_CONCURRENCY, (file) => fixOneFile(report, file));

  const files: FileFixes[] = [];
  const changedFiles: ChangedFile[] = [];
  let autoFixable = 0;
  for (const outcome of outcomes) {
    files.push(outcome.fixes);
    autoFixable = autoFixable + outcome.fixes.appliedCount;
    if (outcome.change !== null) changedFiles.push(outcome.change);
  }

  return {
    response: {
      files: files,
      patch: createCombinedPatch(changedFiles),
      summary: { autoFixable: autoFixable, needsReview: report.summary.totalFindings - autoFixable },
    },
    changedFiles: changedFiles,
  };
};
