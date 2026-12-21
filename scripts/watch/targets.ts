import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { WatchedPackage } from "./watched";

// Which package versions to draft: the one given with --version, or every new major
// that `watch:check` wrote to .watch/new-versions.json.

export const NEW_VERSIONS_PATH = path.join(process.cwd(), ".watch", "new-versions.json");

const newVersionsSchema = z.array(z.object({ package: z.string(), to: z.string() }));

export type NewVersion = z.infer<typeof newVersionsSchema>[number];

export interface Target {
  watched: WatchedPackage;
  to: string;
}

export const readNewVersions = async (filePath: string = NEW_VERSIONS_PATH): Promise<NewVersion[]> => {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    throw new Error("No .watch/new-versions.json yet. Run `npm run watch:check` first, or pass --version.");
  }
  return newVersionsSchema.parse(JSON.parse(text));
};

// With a version: exactly one package (named, or the only one watched).
// Without: the new versions from watch:check, optionally only for one package.
export const pickTargets = (
  watched: WatchedPackage[],
  newVersions: NewVersion[] | null,
  packageName?: string,
  version?: string,
): Target[] => {
  if (version) {
    const found = packageName ? watched.filter((item) => item.package === packageName) : watched;
    if (found.length === 0) throw new Error(`"${packageName}" isn't in watched.json.`);
    if (found.length > 1) throw new Error("Several packages are watched, so --version also needs --package <name>.");
    return [{ watched: found[0], to: version }];
  }

  const targets: Target[] = [];
  for (const item of newVersions ?? []) {
    const match = watched.find((entry) => entry.package === item.package);
    if (match && (!packageName || match.package === packageName)) targets.push({ watched: match, to: item.to });
  }
  return targets;
};
