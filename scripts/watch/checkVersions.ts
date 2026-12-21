import semver from "semver";
import { z } from "zod";
import type { WatchedPackage } from "./watched";

// C1: asks the public npm registry which versions exist and reports NEW MAJOR versions.
// Minor and patch versions are ignored: only a major version can have breaking changes.
// No AI here, and nothing from user repos: only public npm data.

const REGISTRY_URL = "https://registry.npmjs.org";
// GitHub's releases page (100 releases with full notes) can be slow to download.
const TIMEOUT_MS = 30_000;

// We only need the version names. Everything else in the answer is ignored.
const registrySchema = z.object({
  versions: z.record(z.string(), z.unknown()),
});

// Same shape as the built-in fetch, so tests can pass a fake one.
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type CheckResult =
  | { package: string; status: "new-major"; from: string; to: string }
  | { package: string; status: "no-new-major"; lastSeen: string; newestStable: string | null }
  | { package: string; status: "error"; message: string };

// fetch with a time limit. A failure names the URL, so a log line says WHICH download failed.
export const fetchWithTimeout = async (url: string, fetchFn: FetchLike, headers: Record<string, string> = {}): Promise<Response> => {
  try {
    return await fetchFn(url, { headers: headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(`${url} took longer than ${TIMEOUT_MS / 1000} seconds.`);
    }
    throw new Error(`Couldn't reach ${url}: ${error instanceof Error ? error.message : error}`);
  }
};

export const fetchVersions = async (packageName: string, fetchFn: FetchLike = fetch): Promise<string[]> => {
  // Scoped names like "@types/express" need their slash encoded.
  const url = `${REGISTRY_URL}/${packageName.replace("/", "%2F")}`;
  // The short "abbreviated" document: much smaller than the full one.
  const response = await fetchWithTimeout(url, fetchFn, { Accept: "application/vnd.npm.install-v1+json" });
  if (!response.ok) {
    throw new Error(`The npm registry answered ${response.status} for ${packageName}.`);
  }
  const data = registrySchema.parse(await response.json());
  return Object.keys(data.versions);
};

// Stable versions only: "6.0.0-beta.1" and other prereleases are skipped.
const stableVersions = (versions: string[]): string[] => {
  return versions.filter((version) => semver.valid(version) !== null && semver.prerelease(version) === null);
};

// The newest stable version, or null when there is none.
export const newestStable = (versions: string[]): string | null => {
  const stable = stableVersions(versions);
  if (stable.length === 0) return null;
  return semver.rsort(stable)[0];
};

// The newest stable version with a HIGHER MAJOR than lastSeen, or null.
// lastSeen 5.3.0: 5.4.0 → null (only a minor), 6.0.1 → "6.0.1".
export const findNewMajor = (versions: string[], lastSeen: string): string | null => {
  const lastMajor = semver.major(lastSeen);
  const newer = stableVersions(versions).filter((version) => semver.major(version) > lastMajor);
  return newestStable(newer);
};

export interface CheckOptions {
  pretendVersion?: string; // for testing: act as if this version were published
  fetchFn?: FetchLike;
}

// Never throws: a network problem becomes an "error" result, so the other packages still get checked.
export const checkPackage = async (watched: WatchedPackage, options: CheckOptions = {}): Promise<CheckResult> => {
  let versions: string[];
  try {
    versions = await fetchVersions(watched.package, options.fetchFn);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { package: watched.package, status: "error", message: `Couldn't read ${watched.package} from npm: ${message}` };
  }

  if (options.pretendVersion) {
    versions.push(options.pretendVersion);
  }

  const newMajor = findNewMajor(versions, watched.lastSeen);
  if (newMajor) {
    return { package: watched.package, status: "new-major", from: watched.lastSeen, to: newMajor };
  }
  return { package: watched.package, status: "no-new-major", lastSeen: watched.lastSeen, newestStable: newestStable(versions) };
};

// One line per package, for the terminal and the GitHub Actions log.
export const describeResult = (result: CheckResult): string => {
  if (result.status === "new-major") {
    return `🆕 ${result.package}: new major version ${result.to} (last seen ${result.from})`;
  }
  if (result.status === "no-new-major") {
    return `✓ ${result.package}: no new major version (last seen ${result.lastSeen}, newest stable ${result.newestStable ?? "none"})`;
  }
  return `✗ ${result.package}: ${result.message}`;
};
