import type { Finding } from "../scanner";

// Rules where the fix is a pure rename or a reorder of arguments, so the new
// code always does exactly what the old code did. Every other rule needs a human.
export const SAFE_RULE_IDS = ["R1", "R2", "R4", "R5", "R6", "R7", "R8", "R10"];

// Kept import-free (only a type import) so the report page can use it in the browser.
export const isAutoFixable = (finding: Finding): boolean => {
  if (!SAFE_RULE_IDS.includes(finding.ruleId)) return false;
  // "medium" means we are not sure the object is really Express, so we never touch it.
  return finding.confidence === "high";
};
