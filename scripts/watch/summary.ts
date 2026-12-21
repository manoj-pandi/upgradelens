import { REAL_KIND_BY_DRAFT_KIND, type DraftFile } from "./draftSchema";

// The short Markdown file reviewers read next to the JSON draft.

// Inline code that survives backticks inside the text.
const code = (text: string): string => {
  const fence = text.includes("`") ? "``" : "`";
  return `${fence}${text.replace(/\n/g, " ")}${fence}`;
};

export const buildSummary = (draft: DraftFile): string => {
  const lines = [
    `# AI-drafted rules: ${draft.package} ${draft.fromVersion} → ${draft.toVersion}`,
    "",
    `> ⚠️ **${draft.note}**`,
    "> Drafts are never used by the scanner. A real rule needs scanner code, tests, and an entry in `lib/ruleMeta.ts`.",
    "",
    `- Model: \`${draft.model}\`, created ${draft.createdAt}`,
    `- Rules: ${draft.rules.length}`,
  ];
  if (draft.droppedRules > 0) {
    lines.push(`- Dropped: ${draft.droppedRules} rule(s) that cited a URL that wasn't one of the sources`);
  }
  if (draft.inputCut) {
    lines.push("- ✂️ The sources were too long, so only part of them was sent to the AI (see Sources). Some changes may be missing.");
  }

  lines.push("", "## How draft kinds map to our rule kinds", "", "| Draft kind | Real rule kind |", "| --- | --- |");
  for (const [draftKind, realKind] of Object.entries(REAL_KIND_BY_DRAFT_KIND)) {
    lines.push(`| ${draftKind} | ${realKind} |`);
  }

  lines.push("", "## Rules", "");
  if (draft.rules.length === 0) {
    lines.push("The AI found no breaking changes in the sources.");
  }
  for (const rule of draft.rules) {
    lines.push(`### ${rule.id} · ${rule.title}`, "");
    lines.push(`- Kind: ${rule.kind} → **${rule.realKind}** · Confidence: ${rule.confidence}`);
    lines.push(`- Old: ${code(rule.oldApi)}${rule.newApi ? ` · New: ${code(rule.newApi)}` : ""}`);
    if (rule.before) lines.push(`- Before: ${code(rule.before)}`);
    if (rule.after) lines.push(`- After: ${code(rule.after)}`);
    lines.push(`- Source: ${rule.sourceUrl}`, "", rule.explanation, "");
  }

  lines.push("## Sources", "", "Only this public text was sent to the AI.", "");
  for (const source of draft.sources) {
    let sent = `${source.chars} characters`;
    if (source.cut) sent = source.chars === 0 ? "left out (too long)" : `${source.chars} characters, cut short`;
    lines.push(`- [${source.title}](${source.url}): ${sent}`);
  }
  lines.push("");
  return lines.join("\n");
};
