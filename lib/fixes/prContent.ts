import { fileLink } from "../links";
import type { SavedReport } from "../reports";
import { RULE_BY_ID } from "../ruleMeta";
import type { Finding } from "../scanner";
import { SITE_URL } from "../site";
import { REVIEW_REASONS } from "./safeRules";
import { getFindingKey, type FixesResponse } from "./types";

// The title and Markdown body of the "Open PR with fixes" pull request.

export interface LeftOutFile {
  path: string;
  reason: string;
}

export interface PrContentInput {
  report: SavedReport;
  fixes: FixesResponse;
  committedPaths: Set<string>; // files that are really in the commit
  leftOutFiles: LeftOutFile[]; // files with fixes we did NOT commit, and why
}

export interface PrContent {
  title: string;
  body: string;
  fixedCount: number;
}

// GitHub refuses bodies over 65,536 characters. We stop adding items well before that.
const MAX_BODY_LENGTH = 60000;

export const buildPrTitle = (fixedCount: number): string => {
  let changeWord = "changes";
  if (fixedCount === 1) changeWord = "change";
  return `Fix ${fixedCount} Express 5 breaking ${changeWord} (UpgradeLens)`;
};

// A code fence longer than any run of backticks inside the code, so the code can't break out of it.
const fenceFor = (code: string): string => {
  const runs = code.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longest + 1));
};

const prefixLines = (code: string, prefix: string): string => {
  return code
    .split("\n")
    .map((line) => `${prefix} ${line}`)
    .join("\n");
};

const beforeAfter = (before: string, after: string): string => {
  const text = `${prefixLines(before.trim(), "-")}\n${prefixLines(after, "+")}`;
  const fence = fenceFor(text);
  // Indented by two spaces so the block belongs to its list item.
  return [`${fence}diff`, ...text.split("\n"), fence].map((line) => `  ${line}`).join("\n");
};

const where = (report: SavedReport, finding: Finding): string => {
  const link = fileLink(report.owner, report.repo, report.sha, finding.file, finding.line);
  return `[\`${finding.file}:${finding.line}\`](${link})`;
};

const ruleLabel = (ruleId: string): string => {
  const rule = RULE_BY_ID.get(ruleId);
  if (!rule) return `**${ruleId}**`;
  return `**${ruleId}** \`${rule.code}\``;
};

// The generic "this rule is never auto-fixed" reason is said once under the heading,
// so each line only shows a reason when it says something specific.
const reviewItem = (report: SavedReport, finding: Finding, reason: string): string => {
  const item = `- ${where(report, finding)} · ${ruleLabel(finding.ruleId)}`;
  if (reason === REVIEW_REASONS.ruleNeverAutoFixed) return item;
  return `${item} · ${reason}`;
};

// Adds items until the text would pass `limit` characters, then says how many were left out.
export const addItems = (lines: string[], items: string[], limit: number): void => {
  let length = lines.join("\n").length;
  for (let index = 0; index < items.length; index++) {
    if (length + items[index].length > limit) {
      lines.push(`- …and ${items.length - index} more. See the full report.`);
      return;
    }
    lines.push(items[index]);
    length = length + items[index].length + 1;
  }
};

// Said once above the "Needs your review" list (in the PR body and in the webhook comment).
export const REVIEW_INTRO =
  "These lines also break in Express 5, but weren't changed automatically. " +
  "Most use rules that are never fixed automatically, because the right fix depends on your code. " +
  "When there's another reason, it's shown next to the line.";

export interface FixListItems {
  fixedItems: string[]; // one Markdown item per fix that is in the commit
  reviewItems: string[]; // one Markdown item per line the owner must check
}

// Splits the fixes into "fixed in the commit" and "needs your review".
// Shared by the "Open PR with fixes" body and the pull request comment.
export const collectItems = ({ report, fixes, committedPaths, leftOutFiles }: PrContentInput): FixListItems => {
  // Every finding by its key, so we can show its line and old code.
  const findingByKey = new Map<string, Finding>();
  for (const file of report.files) {
    for (const finding of file.findings) findingByKey.set(getFindingKey(finding), finding);
  }

  const reasonByLeftOutPath = new Map(leftOutFiles.map((file) => [file.path, file.reason]));
  const fixedItems: string[] = [];
  const reviewItems: string[] = [];

  for (const file of fixes.files) {
    for (const fixed of file.applied) {
      const finding = findingByKey.get(fixed.key);
      if (!finding) continue;

      if (committedPaths.has(file.path)) {
        fixedItems.push(`- ${where(report, finding)}\n${beforeAfter(finding.code, fixed.fixedCode)}`);
      } else {
        // A safe fix in a file we didn't commit: the owner has to apply it by hand.
        const reason = reasonByLeftOutPath.get(file.path) ?? "Not included in this pull request.";
        reviewItems.push(reviewItem(report, finding, reason));
      }
    }
    for (const skipped of file.skipped) {
      const finding = findingByKey.get(skipped.key);
      if (!finding) continue;
      reviewItems.push(reviewItem(report, finding, skipped.reason));
    }
  }

  return { fixedItems, reviewItems };
};

export const buildPrContent = (input: PrContentInput): PrContent => {
  const { report } = input;
  const { fixedItems, reviewItems } = collectItems(input);

  const reportUrl = `${SITE_URL}/report/${report.id}`;
  const lines: string[] = [
    "UpgradeLens checked this repo for code that breaks when you upgrade from Express 4 to Express 5.",
    "This pull request contains only the safe, mechanical fixes. Please read the changes and run your tests before merging.",
    "",
    `Based on commit ${report.sha}. If your default branch has changed since then, check for conflicts before merging.`,
    "",
    `## ✅ Fixed automatically (${fixedItems.length})`,
    "",
  ];

  // The fixed list may use half of the space, so the review list always has room too.
  addItems(lines, fixedItems, MAX_BODY_LENGTH / 2);

  lines.push("", `## ⚠️ Needs your review (${reviewItems.length})`, "");
  if (reviewItems.length === 0) {
    lines.push("Nothing else was found. Still run your tests after upgrading.");
  } else {
    lines.push(REVIEW_INTRO, "");
    addItems(lines, reviewItems, MAX_BODY_LENGTH);
  }

  lines.push("", "---", `Full report: ${reportUrl}`, "");

  return { title: buildPrTitle(fixedItems.length), body: lines.join("\n"), fixedCount: fixedItems.length };
};
