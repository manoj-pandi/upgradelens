import { readFile } from "node:fs/promises";
import { RULES } from "../../lib/ruleMeta";
import { draftFileSchema } from "./draftSchema";
import { compareRules } from "./matchRules";

// `npm run watch:compare -- rules/drafts/express-5.0.0.json`
// Prints which drafts match our real rules (lib/ruleMeta.ts), which real rules were missed,
// and which drafts are extra. Matching is by API name only, so read "extra" drafts yourself:
// some may be real breaking changes our rules don't cover yet.

const main = async () => {
  const filePath = process.argv[2];
  if (!filePath) throw new Error("Give the draft file, e.g. npm run watch:compare -- rules/drafts/express-5.0.0.json");

  const draft = draftFileSchema.parse(JSON.parse(await readFile(filePath, "utf8")));
  const result = compareRules(
    draft.rules.map((rule) => ({ id: rule.id, api: rule.oldApi })),
    RULES.map((rule) => ({ id: rule.id, api: rule.code })),
  );

  const realCount = RULES.length;
  const matchedReal = realCount - result.missed.length - result.unnamed.length;
  console.log(`Draft: ${draft.package} ${draft.fromVersion} → ${draft.toVersion} (${draft.rules.length} drafts, model ${draft.model})`);
  console.log(`Real rules: ${realCount}\n`);

  console.log(`Matched real rules: ${matchedReal} of ${realCount}`);
  for (const match of result.matches) {
    const rule = draft.rules.find((item) => item.id === match.draftId);
    console.log(`  ${match.draftId} ↔ ${match.realIds.join(", ")}   ${rule?.oldApi ?? ""}`);
  }

  console.log(`\nMissed real rules: ${result.missed.length}`);
  for (const rule of result.missed) console.log(`  ${rule.id}   ${rule.api}`);

  console.log(`\nExtra drafts (no matching real rule): ${result.extra.length}`);
  for (const rule of result.extra) console.log(`  ${rule.id}   ${rule.api}`);

  if (result.unnamed.length > 0) {
    console.log(`\nReal rules without an API name, check by hand: ${result.unnamed.length}`);
    for (const rule of result.unnamed) console.log(`  ${rule.id}   ${rule.api}`);
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
