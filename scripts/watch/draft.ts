import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildDraft } from "./buildDraft";
import { createGemini, getModelName } from "./gemini";
import { readOptions } from "./options";
import { buildSummary } from "./summary";
import { readWatched, type WatchedPackage } from "./watched";

// `npm run watch:draft`: drafts rules for new major versions.
//   --version 5.0.0     draft for this version (must be published on npm)
//   --package express   which package (needed when several are watched)
//   --dry-run           print the result, write nothing
// Without --version it drafts every version in .watch/new-versions.json (from watch:check).
// Output: rules/drafts/<package>-<version>.json and .md. Drafts are never used by the scanner.

const NEW_VERSIONS_PATH = path.join(process.cwd(), ".watch", "new-versions.json");
const DRAFTS_DIR = path.join(process.cwd(), "rules", "drafts");

// "@scope/name" → "scope-name", so it is safe as a file name.
const fileBase = (packageName: string, version: string): string => {
  return `${packageName.replace(/^@/, "").replace(/\//g, "-")}-${version}`;
};

const readNewVersions = async (): Promise<{ package: string; to: string }[]> => {
  try {
    return JSON.parse(await readFile(NEW_VERSIONS_PATH, "utf8"));
  } catch {
    throw new Error("No .watch/new-versions.json yet. Run `npm run watch:check` first, or pass --version.");
  }
};

const pickTargets = async (watched: WatchedPackage[], packageName?: string, version?: string) => {
  if (version) {
    const found = packageName ? watched.filter((item) => item.package === packageName) : watched;
    if (found.length === 0) throw new Error(`"${packageName}" isn't in watched.json.`);
    if (found.length > 1) throw new Error("Several packages are watched, so --version also needs --package <name>.");
    return [{ watched: found[0], to: version }];
  }
  const targets = [];
  for (const item of await readNewVersions()) {
    const match = watched.find((entry) => entry.package === item.package);
    if (match && (!packageName || match.package === packageName)) targets.push({ watched: match, to: item.to });
  }
  return targets;
};

const main = async () => {
  const options = readOptions(process.argv.slice(2));
  const targets = await pickTargets(await readWatched(), options.packageName, options.pretendVersion);
  if (targets.length === 0) {
    console.log("No new versions to draft.");
    return;
  }

  const model = getModelName();
  const generate = createGemini(model);

  for (const target of targets) {
    const draft = await buildDraft({ watched: target.watched, to: target.to, model, generate });
    const summary = buildSummary(draft);
    console.log(`Drafted ${draft.rules.length} rule(s), dropped ${draft.droppedRules}.`);

    if (options.dryRun) {
      console.log("\nDry run: nothing was written. The summary would be:\n");
      console.log(summary);
      continue;
    }
    await mkdir(DRAFTS_DIR, { recursive: true });
    const base = path.join(DRAFTS_DIR, fileBase(draft.package, draft.toVersion));
    await writeFile(`${base}.json`, `${JSON.stringify(draft, null, 2)}\n`);
    await writeFile(`${base}.md`, summary);
    console.log(`Wrote ${path.relative(process.cwd(), base)}.json and .md`);
  }
};

main().catch((error: unknown) => {
  // Only the message: never a stack with request details, never the API key.
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
