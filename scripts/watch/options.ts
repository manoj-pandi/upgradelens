import { parseArgs } from "node:util";
import semver from "semver";

// Command-line options for `npm run watch:check`:
//   --dry-run            print the result, write nothing
//   --version 6.0.0      pretend this version was just published (for testing)
//   --package express    only check this package (needed with --version when several are watched)

export interface WatchOptions {
  dryRun: boolean;
  pretendVersion?: string;
  packageName?: string;
}

export const readOptions = (args: string[]): WatchOptions => {
  // strict: an unknown or misspelled option is an error, not silently ignored.
  const { values } = parseArgs({
    args: args,
    strict: true,
    options: {
      "dry-run": { type: "boolean", default: false },
      version: { type: "string" },
      package: { type: "string" },
    },
  });

  const pretendVersion = values.version;
  if (pretendVersion !== undefined) {
    if (semver.valid(pretendVersion) === null || semver.prerelease(pretendVersion) !== null) {
      throw new Error(`--version must be a stable version like 6.0.0, not "${pretendVersion}".`);
    }
  }

  return { dryRun: values["dry-run"] ?? false, pretendVersion: pretendVersion, packageName: values.package };
};
