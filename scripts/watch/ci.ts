import { readFile } from "node:fs/promises";
import path from "node:path";
import { draftFileSchema } from "./draftSchema";
import { readOptions } from "./options";
import { buildPrBody, buildPrTitle, draftBranchName } from "./prBody";
import { pickTargets, readNewVersions } from "./targets";
import { packageSlug, raiseLastSeen, readWatched, writeWatched } from "./watched";

// Small commands for the GitHub Actions workflow (.github/workflows/watch-versions.yml):
//   npx tsx scripts/watch/ci.ts targets [--version 6.0.0] [--package express]
//       one line per version to draft: "<package> <version> <branch>"
//   npx tsx scripts/watch/ci.ts mark-seen --package express --version 6.0.0
//       raises lastSeen in watched.json (never lowers it)
//   npx tsx scripts/watch/ci.ts pr-title --package express --version 6.0.0
//   npx tsx scripts/watch/ci.ts pr-body --package express --version 6.0.0
//       print the approval PR's title or Markdown body

const needs = (value: string | undefined, name: string): string => {
  if (!value) throw new Error(`This command needs --${name}.`);
  return value;
};

const readDraft = async (packageName: string, version: string) => {
  const file = path.join(process.cwd(), "rules", "drafts", `${packageSlug(packageName)}-${version}.json`);
  return draftFileSchema.parse(JSON.parse(await readFile(file, "utf8")));
};

const main = async () => {
  const [command, ...rest] = process.argv.slice(2);
  const options = readOptions(rest);
  const watched = await readWatched();

  if (command === "targets") {
    const newVersions = options.pretendVersion ? null : await readNewVersions();
    for (const target of pickTargets(watched, newVersions, options.packageName, options.pretendVersion)) {
      console.log(`${target.watched.package} ${target.to} ${draftBranchName(target.watched.package, target.to)}`);
    }
  } else if (command === "mark-seen") {
    const packageName = needs(options.packageName, "package");
    await writeWatched(raiseLastSeen(watched, packageName, needs(options.pretendVersion, "version")));
    const updated = (await readWatched()).find((item) => item.package === packageName);
    console.log(`lastSeen for ${packageName}: ${updated?.lastSeen}`);
  } else if (command === "pr-title" || command === "pr-body") {
    const packageName = needs(options.packageName, "package");
    const draft = await readDraft(packageName, needs(options.pretendVersion, "version"));
    const lastSeen = watched.find((item) => item.package === packageName)?.lastSeen ?? "";
    console.log(command === "pr-title" ? buildPrTitle(draft) : buildPrBody(draft, lastSeen));
  } else {
    throw new Error("Use one of: targets, mark-seen, pr-title, pr-body.");
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
