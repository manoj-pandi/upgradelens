import type { Finding } from "../scanner";

// Shared by the API and the report page, so this file must stay import-free at runtime.

// A finding is identified by where it is and which rule found it.
export const getFindingKey = (finding: Finding): string => {
  return `${finding.file}:${finding.line}:${finding.column}:${finding.ruleId}`;
};

export interface FixedFinding {
  key: string;
  diff: string; // a small diff with only this finding's change
  fixedCode: string; // the new code, for the "Copy fix" button
}

export interface ReviewFinding {
  key: string;
  reason: string; // why it isn't fixed automatically
}

export interface FileFixes {
  path: string;
  diff: string; // every safe fix in this file ("" when nothing changed)
  appliedCount: number;
  applied: FixedFinding[];
  skipped: ReviewFinding[];
}

export interface FixesSummary {
  autoFixable: number;
  needsReview: number;
}

export interface FixesResponse {
  files: FileFixes[];
  patch: string; // all files in one .patch for `git apply`
  summary: FixesSummary;
}
