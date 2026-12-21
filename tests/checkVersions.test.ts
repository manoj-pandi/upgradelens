import { describe, expect, it, vi } from "vitest";
import { checkPackage, describeResult, findNewMajor, type FetchLike } from "@/scripts/watch/checkVersions";
import { readOptions } from "@/scripts/watch/options";
import type { WatchedPackage } from "@/scripts/watch/watched";

// No real network: every test passes a fake fetch.

const EXPRESS: WatchedPackage = {
  package: "express",
  typesPackage: "@types/express",
  githubRepo: "expressjs/express",
  lastSeen: "5.3.0",
};

// A fake npm registry answer listing these versions.
const registryWith = (versions: string[]): FetchLike => {
  const body = { versions: Object.fromEntries(versions.map((version) => [version, {}])) };
  return vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
};

describe("findNewMajor", () => {
  it("returns the newest stable version of a higher major", () => {
    expect(findNewMajor(["5.3.0", "6.0.0", "6.0.1", "5.4.0"], "5.3.0")).toBe("6.0.1");
  });

  it("ignores minor and patch versions", () => {
    expect(findNewMajor(["5.3.0", "5.4.0", "5.3.1"], "5.3.0")).toBeNull();
  });

  it("ignores prereleases and names that aren't versions", () => {
    expect(findNewMajor(["5.3.0", "6.0.0-beta.1", "6.0.0-rc.2", "latest"], "5.3.0")).toBeNull();
  });
});

describe("checkPackage", () => {
  it("new major found", async () => {
    const fetchFn = registryWith(["4.22.3", "5.3.0", "6.0.0"]);
    const result = await checkPackage(EXPRESS, { fetchFn });
    expect(result).toEqual({ package: "express", status: "new-major", from: "5.3.0", to: "6.0.0" });
    expect(describeResult(result)).toBe("🆕 express: new major version 6.0.0 (last seen 5.3.0)");
  });

  it("asks the registry for the short document of the right package", async () => {
    const fetchFn = registryWith(["5.3.0"]);
    await checkPackage({ ...EXPRESS, package: "@types/express" }, { fetchFn });
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url).toBe("https://registry.npmjs.org/@types%2Fexpress");
    expect(init?.headers).toEqual({ Accept: "application/vnd.npm.install-v1+json" });
  });

  it("nothing new: only a minor version was published", async () => {
    const result = await checkPackage(EXPRESS, { fetchFn: registryWith(["5.3.0", "5.4.0"]) });
    expect(result).toEqual({ package: "express", status: "no-new-major", lastSeen: "5.3.0", newestStable: "5.4.0" });
  });

  it("a prerelease of the next major is ignored", async () => {
    const result = await checkPackage(EXPRESS, { fetchFn: registryWith(["5.3.0", "6.0.0-beta.1"]) });
    expect(result.status).toBe("no-new-major");
  });

  it("--version pretends a version was published", async () => {
    const result = await checkPackage(EXPRESS, { fetchFn: registryWith(["5.3.0"]), pretendVersion: "6.0.0" });
    expect(result).toEqual({ package: "express", status: "new-major", from: "5.3.0", to: "6.0.0" });
  });

  it("network error: an error result, not a crash", async () => {
    const fetchFn: FetchLike = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const result = await checkPackage(EXPRESS, { fetchFn });
    expect(result).toEqual({ package: "express", status: "error", message: "Couldn't read express from npm: Couldn't reach https://registry.npmjs.org/express: fetch failed" });
  });

  it("the registry answers with an error status", async () => {
    const fetchFn: FetchLike = vi.fn(async () => new Response("down", { status: 503 }));
    const result = await checkPackage(EXPRESS, { fetchFn });
    expect(result.status).toBe("error");
    expect(describeResult(result)).toBe("✗ express: Couldn't read express from npm: The npm registry answered 503 for express.");
  });

  it("an answer without a version list is an error", async () => {
    const fetchFn: FetchLike = vi.fn(async () => new Response(JSON.stringify({ error: "odd" }), { status: 200 }));
    expect((await checkPackage(EXPRESS, { fetchFn })).status).toBe("error");
  });
});

describe("readOptions", () => {
  it("reads --dry-run, --version and --package", () => {
    expect(readOptions(["--dry-run", "--version", "6.0.0", "--package", "express"])).toEqual({
      dryRun: true,
      pretendVersion: "6.0.0",
      packageName: "express",
    });
    expect(readOptions([])).toEqual({ dryRun: false, pretendVersion: undefined, packageName: undefined });
  });

  it("refuses a version that isn't a stable x.y.z", () => {
    expect(() => readOptions(["--version", "6"])).toThrow("--version must be a stable version");
    expect(() => readOptions(["--version", "6.0.0-beta.1"])).toThrow("--version must be a stable version");
  });

  it("refuses unknown options, so typos don't pass silently", () => {
    expect(() => readOptions(["--dryrun"])).toThrow();
  });
});
