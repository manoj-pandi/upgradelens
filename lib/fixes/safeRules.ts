import type { Finding } from "../scanner";

// Rules where the fix is a pure rename or a reorder of arguments, so the new
// code always does exactly what the old code did. Every other rule needs a human.
export const SAFE_RULE_IDS = ["R1", "R2", "R4", "R5", "R6", "R7", "R8", "R10"];

export const REVIEW_REASONS = {
  ruleNeverAutoFixed: "This rule is never fixed automatically, because the right fix depends on your code.",
  notSure: "This call isn't inside a route handler we recognized, so it might not be Express.",
};

// Returns null when the finding may be auto-fixed, or the reason it may not.
// Kept import-free (only a type import) so the report page can use it in the browser.
export const whyNotAutoFixable = (finding: Finding): string | null => {
  if (!SAFE_RULE_IDS.includes(finding.ruleId)) return REVIEW_REASONS.ruleNeverAutoFixed;
  // "medium" means we are not sure the object is really Express, so we never touch it.
  if (finding.confidence !== "high") return REVIEW_REASONS.notSure;
  return null;
};

export const isAutoFixable = (finding: Finding): boolean => {
  return whyNotAutoFixable(finding) === null;
};
