import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkPackage, describeResult, type CheckResult } from "./checkVersions";
import { readOptions } from "./options";
import { readWatched, type WatchedPackage } from "./watched";

// `npm run watch:check`: checks every package in watched.json for a new major version.
// Unless --dry-run is given, it writes the new ones to .watch/new-versions.json
// (not committed) for the next step (drafting rules) to read.

const RESULT_PATH = path.join(process.cwd(), ".watch", "new-versions.json");

// With --version, we must know which ONE package it is for.
const pickPackages = (watched: WatchedPackage[], packageName?: string, pretendVersion?: string): WatchedPackage[] => {
  if (packageName) {
    const found = watched.filter((item) => item.package === packageName);
    if (found.length === 0) throw new Error(`"${packageName}" isn't in watched.json.`);
    return found;
  }
  if (pretendVersion && watched.length > 1) {
    throw new Error("Several packages are watched, so --version also needs --package <name>.");
  }
  return watched;
};

const main = async () => {
  const options = readOptions(process.argv.slice(2));
  const watched = pickPackages(await readWatched(), options.packageName, options.pretendVersion);

  if (options.pretendVersion) {
    console.log(`Pretending ${options.pretendVersion} was just published (--version).`);
  }

  const results: CheckResult[] = [];
  for (const item of watched) {
    const result = await checkPackage(item, { pretendVersion: options.pretendVersion });
    console.log(describeResult(result));
    results.push(result);
  }

  const newMajors = results.filter((result) => result.status === "new-major");
  if (options.dryRun) {
    console.log("Dry run: nothing was written.");
  } else {
    await mkdir(path.dirname(RESULT_PATH), { recursive: true });
    await writeFile(RESULT_PATH, `${JSON.stringify(newMajors, null, 2)}\n`);
    console.log(`Wrote ${newMajors.length} new version(s) to ${path.relative(process.cwd(), RESULT_PATH)}.`);
  }

  // A failed check must be visible (a red run in GitHub Actions), not look like "nothing new".
  if (results.some((result) => result.status === "error")) {
    process.exitCode = 1;
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
