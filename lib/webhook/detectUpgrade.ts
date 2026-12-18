import semver from "semver";

// Does this PR upgrade Express from 4 (or older) to 5 or newer?
// Only the ROOT package.json is read. Ranges we can't read are ignored:
// when in doubt, we do nothing.

const UNREADABLE = new Set(["", "*", "x", "latest", "next"]);

// The express range from a package.json text, or null.
export const readExpressRange = (packageJsonText: string | null): string | null => {
  if (packageJsonText === null) return null;

  let pkg: unknown;
  try {
    pkg = JSON.parse(packageJsonText);
  } catch {
    return null; // not valid JSON
  }
  if (typeof pkg !== "object" || pkg === null) return null;

  const record = pkg as Record<string, unknown>;
  for (const field of ["dependencies", "devDependencies"]) {
    const deps = record[field];
    if (typeof deps === "object" && deps !== null) {
      const range = (deps as Record<string, unknown>).express;
      if (typeof range === "string") return range;
    }
  }
  return null;
};

// The lowest major version a range allows, e.g. "^4.18.2" → 4, ">=5" → 5.
// null for anything we can't read: "*", "latest", git URLs, "workspace:*", "npm:…", …
export const lowestMajor = (range: string | null): number | null => {
  if (range === null) return null;
  const trimmed = range.trim();
  if (UNREADABLE.has(trimmed) || semver.validRange(trimmed) === null) return null;

  const min = semver.minVersion(trimmed);
  return min === null ? null : min.major;
};

export const isExpressUpgrade = (baseRange: string | null, headRange: string | null): boolean => {
  const before = lowestMajor(baseRange);
  const after = lowestMajor(headRange);
  if (before === null || after === null) return false;
  return before < 5 && after >= 5;
};
