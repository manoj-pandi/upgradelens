import { readFile } from "node:fs/promises";
import path from "node:path";
import semver from "semver";
import { z } from "zod";

// watched.json (repo root) lists the packages we watch for new major versions.
// To watch another package later, add one more entry to that file.

export const WATCHED_PATH = path.join(process.cwd(), "watched.json");

const watchedPackageSchema = z.object({
  package: z.string().min(1), // the npm name, e.g. "express"
  typesPackage: z.string().min(1).optional(), // its type definitions, e.g. "@types/express"
  // More type packages to compare. @types/express mostly re-exports @types/express-serve-static-core,
  // which is where methods like Request.param are declared.
  relatedTypesPackages: z.array(z.string().min(1)).optional(),
  githubRepo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "githubRepo must look like owner/repo"),
  // The newest version we already know about. Only a NEWER MAJOR version counts as new.
  lastSeen: z.string().refine((value) => semver.valid(value) !== null, "lastSeen must be a version like 5.3.0"),
});

export const watchedListSchema = z.array(watchedPackageSchema);

export type WatchedPackage = z.infer<typeof watchedPackageSchema>;

export const readWatched = async (filePath: string = WATCHED_PATH): Promise<WatchedPackage[]> => {
  const text = await readFile(filePath, "utf8");
  return watchedListSchema.parse(JSON.parse(text));
};
