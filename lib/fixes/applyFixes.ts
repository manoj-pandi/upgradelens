import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import type * as t from "@babel/types";
import { getParserPlugins, type Finding } from "../scanner";
import { RULE_FIXES, type TextEdit } from "./rules";
import { REVIEW_REASONS, whyNotAutoFixable } from "./safeRules";

export interface SkippedFix {
  finding: Finding;
  reason: string;
}

export interface FixResult {
  newContent: string;
  applied: Finding[];
  skipped: SkippedFix[];
}

export const SKIP_REASONS = {
  notSafe: REVIEW_REASONS.ruleNeverAutoFixed,
  notSure: REVIEW_REASONS.notSure,
  fileDidNotParse: "The file could not be parsed for fixing.",
  notFound: "Couldn't find the flagged code at this line and column.",
  chained: "Part of a method chain, so please fix it by hand.",
  wrongShape: "The code doesn't have the exact shape this fix expects.",
  overlaps: "Overlaps with another fix in the same code, so please fix it by hand.",
  resultDidNotParse: "result did not parse",
};

// ---------- Parsing ----------

// Same parser and plugins as the scanner, so line and column numbers match the findings.
// Two differences, both on purpose:
// - no errorRecovery: we only rewrite files that are fully valid.
// - createParenthesizedExpressions: a node like `(obj)` then includes its parentheses,
//   so cutting or moving its text can never leave a stray ")" behind.
export const parseForFixing = (code: string, filename: string) => {
  return parse(code, {
    sourceType: "unambiguous",
    plugins: getParserPlugins(filename),
    createParenthesizedExpressions: true,
  });
};

const parsesCleanly = (code: string, filename: string): boolean => {
  try {
    parseForFixing(code, filename);
    return true;
  } catch {
    return false;
  }
};

// ---------- Finding the flagged calls ----------

const positionKey = (line: number, column: number): string => `${line}:${column}`;

// Every call in the file, grouped by where it starts. A chain like
// app.del("/x", h).get("/y", h) has two calls starting at the same spot.
const collectCallsByPosition = (ast: t.File): Map<string, t.CallExpression[]> => {
  const callsByPosition = new Map<string, t.CallExpression[]>();

  traverse(ast, {
    CallExpression(path) {
      const start = path.node.loc?.start;
      if (!start) return;
      const key = positionKey(start.line, start.column);
      const calls = callsByPosition.get(key) ?? [];
      calls.push(path.node);
      callsByPosition.set(key, calls);
    },
  });

  return callsByPosition;
};

interface FixOutcome {
  edits: TextEdit[];
  reason: string | null; // null means the fix can be applied
}

const getFixEdits = (finding: Finding, callsByPosition: Map<string, t.CallExpression[]>, code: string): FixOutcome => {
  const ruleFix = RULE_FIXES[finding.ruleId];
  const reviewReason = whyNotAutoFixable(finding);
  if (reviewReason !== null) return { edits: [], reason: reviewReason };
  if (ruleFix === undefined) return { edits: [], reason: SKIP_REASONS.notSafe };

  const calls = callsByPosition.get(positionKey(finding.line, finding.column)) ?? [];
  if (calls.length === 0) return { edits: [], reason: SKIP_REASONS.notFound };
  if (calls.length > 1) return { edits: [], reason: SKIP_REASONS.chained };

  const call = calls[0];
  if (!ruleFix.matches(call)) return { edits: [], reason: SKIP_REASONS.wrongShape };

  const risk = ruleFix.findRisk ? ruleFix.findRisk(call, code) : null;
  if (risk !== null) return { edits: [], reason: risk };

  return { edits: ruleFix.getEdits(call, code), reason: null };
};

// ---------- Applying text edits ----------

// Two edits clash if their ranges overlap. An insert exactly at the edge of another edit is fine.
const editsOverlap = (a: TextEdit, b: TextEdit): boolean => {
  return a.start < b.end && b.start < a.end;
};

const overlapsAny = (newEdits: TextEdit[], acceptedEdits: TextEdit[]): boolean => {
  return newEdits.some((edit) => acceptedEdits.some((accepted) => editsOverlap(edit, accepted)));
};

// Apply from the end of the file backwards, so earlier positions stay correct.
const applyEdits = (code: string, edits: TextEdit[]): string => {
  const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end);
  let result = code;
  for (const edit of sorted) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
};

const skipAll = (findings: Finding[], reason: string): SkippedFix[] => {
  return findings.map((finding) => ({ finding: finding, reason: reason }));
};

// ---------- The fix engine ----------

// All findings must belong to the same file. A finding that can't be fixed is
// skipped with a reason; the rest of the file is still fixed.
export const applyFixes = (fileContent: string, findings: Finding[]): FixResult => {
  if (findings.length === 0) {
    return { newContent: fileContent, applied: [], skipped: [] };
  }
  const filename = findings[0].file;

  let ast: t.File;
  try {
    ast = parseForFixing(fileContent, filename);
  } catch {
    return { newContent: fileContent, applied: [], skipped: skipAll(findings, SKIP_REASONS.fileDidNotParse) };
  }

  const callsByPosition = collectCallsByPosition(ast);

  const acceptedEdits: TextEdit[] = [];
  const applied: Finding[] = [];
  const skipped: SkippedFix[] = [];
  for (const finding of findings) {
    const outcome = getFixEdits(finding, callsByPosition, fileContent);

    if (outcome.reason !== null) {
      skipped.push({ finding: finding, reason: outcome.reason });
    } else if (overlapsAny(outcome.edits, acceptedEdits)) {
      skipped.push({ finding: finding, reason: SKIP_REASONS.overlaps });
    } else {
      acceptedEdits.push(...outcome.edits);
      applied.push(finding);
    }
  }

  if (applied.length === 0) {
    return { newContent: fileContent, applied: [], skipped: skipped };
  }

  const newContent = applyEdits(fileContent, acceptedEdits);

  // Safety net: if our edits broke the file, we keep the original and fix nothing in it.
  if (!parsesCleanly(newContent, filename)) {
    return { newContent: fileContent, applied: [], skipped: skipAll(findings, SKIP_REASONS.resultDidNotParse) };
  }

  return { newContent: newContent, applied: applied, skipped: skipped };
};
