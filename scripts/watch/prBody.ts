import type { DraftFile } from "./draftSchema";
import { packageSlug } from "./watched";

// The approval pull request the daily workflow opens with a new draft.

// One branch per package version. The workflow skips a version when a PR from this branch exists.
export const draftBranchName = (packageName: string, version: string): string => {
  return `upgradelens-rules/${packageSlug(packageName)}-${version}`;
};

export const buildPrTitle = (draft: DraftFile): string => {
  return `Draft rules for ${draft.package} ${draft.toVersion} (AI-drafted, needs review)`;
};

// "3 renamed, 1 removed": only the values that occur, in a fixed order.
const countBy = (values: string[], order: string[]): string => {
  const parts = order
    .map((key) => ({ key, count: values.filter((value) => value === key).length }))
    .filter((item) => item.count > 0)
    .map((item) => `${item.count} ${item.key}`);
  return parts.length > 0 ? parts.join(", ") : "none";
};

export const buildPrBody = (draft: DraftFile, lastSeen: string): string => {
  const base = `rules/drafts/${packageSlug(draft.package)}-${draft.toVersion}`;
  const kinds = countBy(
    draft.rules.map((rule) => rule.kind),
    ["removed", "renamed", "signature-changed", "behavior-changed"],
  );
  const confidence = countBy(
    draft.rules.map((rule) => rule.confidence),
    ["high", "medium", "low"],
  );

  let watchedLine = `\`watched.json\`: lastSeen for ${draft.package} is now ${lastSeen}, so this version isn't reported again after merging.`;
  if (lastSeen !== draft.toVersion) {
    watchedLine = `\`watched.json\`: unchanged. lastSeen ${lastSeen} is already newer (this was a manual run for an older version).`;
  }

  const lines = [
    `> ⚠️ **${draft.note}**`,
    "",
    "Opened by the daily version watcher (`.github/workflows/watch-versions.yml`). It only adds draft files and",
    "updates `watched.json`. Drafts are data: the scanner never reads `rules/drafts/`, so merging changes nothing for users.",
    "",
    "## What changed",
    "",
    `- New major version: **${draft.package} ${draft.toVersion}**, compared with ${draft.fromVersion} (the newest earlier stable version).`,
    `- Draft rules: **${draft.rules.length}** (${kinds}). Confidence: ${confidence}.`,
  ];
  if (draft.droppedRules > 0) {
    lines.push(`- Dropped: ${draft.droppedRules} rule(s) that cited a URL that wasn't one of the sources.`);
  }
  if (draft.inputCut) {
    lines.push("- ✂️ The sources were too long, so only part of them was sent to the AI. Some changes may be missing.");
  }
  lines.push(
    `- Files: \`${base}.json\` (the rules) and \`${base}.md\` (a readable summary).`,
    `- ${watchedLine}`,
    `- Model: \`${draft.model}\`.`,
    "",
    "## Sources used",
    "",
    "Only this public text was sent to the AI:",
    "",
  );
  for (const source of draft.sources) {
    let sent = `${source.chars} characters`;
    if (source.cut) sent = source.chars === 0 ? "left out (too long)" : `${source.chars} characters, cut short`;
    lines.push(`- [${source.title}](${source.url}): ${sent}`);
  }

  lines.push(
    "",
    "## Reviewer checklist",
    "",
    "- [ ] Check every rule in the `.md` summary against its source link. Delete rules that are wrong, vague, or not breaking.",
    "- [ ] Look for breaking changes the draft missed (release notes, the official migration guide).",
    `- [ ] Compare with the existing rules: \`npm run watch:compare -- ${base}.json\``,
    "- [ ] For each rule worth keeping, make a separate change by hand: scanner code, tests (one that matches, one that doesn't), and an entry in `lib/ruleMeta.ts`.",
    "- [ ] Treat auto-fixes separately: drafts always say `suggestedAutoFix: false`.",
    "",
  );
  return lines.join("\n");
};
