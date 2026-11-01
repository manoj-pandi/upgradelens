// Tests for lib/scanRepo.ts. Like tests/github.test.ts, nothing talks to the real GitHub:
// we replace ("mock") the GitHub calls with fakes that return a tiny pretend repo.
import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";
import { octokit } from "@/lib/github";
import { ScanError } from "@/lib/scanError";
import { resolveRepo, scanRepo, type RepoTarget } from "@/lib/scanRepo";

// Builds a fake GitHub error with a status code and optional response headers.
const githubError = (status: number, message = "error", headers: Record<string, string> = {}) => {
  return new RequestError(message, status, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status, url: "https://api.github.com/x", headers, data: {} },
  });
};

// The commit every test scans.
const TARGET: RepoTarget = { owner: "o", repo: "r", branch: "main", sha: "commit1" };

// Sets up a pretend repo: file path → file content. To keep it simple, each file's sha is just its path.
// Files listed in `failingFiles` throw a GitHub server error (500) when downloaded.
//
// About `as never`: our fakes only contain the few fields our code reads, but TypeScript expects
// GitHub's full response type (dozens of fields). `as never` tells TypeScript "accept this fake as it is".
// It's only used in tests.
const mockRepo = (files: Record<string, string>, failingFiles: string[] = []) => {
  const tree = Object.keys(files).map((path) => {
    return { path: path, type: "blob", size: 100, sha: path };
  });
  vi.spyOn(octokit.rest.git, "getTree").mockResolvedValue({ data: { tree, truncated: false } } as never);

  const fakeGetBlob = async (args: { file_sha: string }) => {
    if (failingFiles.includes(args.file_sha)) {
      throw githubError(500);
    }
    // GitHub sends file content base64-encoded, so our fake does too.
    const content = Buffer.from(files[args.file_sha]).toString("base64");
    return { data: { encoding: "base64", content: content } };
  };
  vi.spyOn(octokit.rest.git, "getBlob").mockImplementation(fakeGetBlob as never);
};

// Put the real octokit methods back, and turn console.error back on, after each test.
afterEach(() => {
  vi.restoreAllMocks();
});

// Some tests trigger console.error on purpose. This keeps the test output clean.
const hideErrorLogs = () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
};

describe("resolveRepo", () => {
  it("finds the default branch and its latest commit", async () => {
    vi.spyOn(octokit.rest.repos, "get").mockResolvedValue({ data: { default_branch: "main" } } as never);
    vi.spyOn(octokit.rest.repos, "getBranch").mockResolvedValue({ data: { commit: { sha: "abc123" } } } as never);

    const target = await resolveRepo("https://github.com/expressjs/express.git");

    expect(target).toEqual({ owner: "expressjs", repo: "express", branch: "main", sha: "abc123" });
  });

  it("turns a 404 into a friendly ScanError with status 404", async () => {
    hideErrorLogs();
    vi.spyOn(octokit.rest.repos, "get").mockRejectedValue(githubError(404));

    await expect(resolveRepo("https://github.com/o/missing")).rejects.toThrow(ScanError);
    await expect(resolveRepo("https://github.com/o/missing")).rejects.toMatchObject({
      status: 404,
      message: "Repo not found, or it's private.",
    });
  });

  it("turns a rate limit into status 429", async () => {
    hideErrorLogs();
    vi.spyOn(octokit.rest.repos, "get").mockRejectedValue(githubError(403, "x", { "x-ratelimit-remaining": "0" }));

    await expect(resolveRepo("https://github.com/o/r")).rejects.toMatchObject({ status: 429 });
  });
});

describe("scanRepo", () => {
  it("scans every code file and adds up the findings", async () => {
    mockRepo({
      "src/b.js": `app.get("/x", (req, res) => res.send(200));`, // R7 (app crash)
      "src/a.js": `app.del("/x", h);\napp.use(express.urlencoded());`, // R1 (app crash) + C3 (silent bug)
      "src/clean.js": `app.delete("/x", h);`, // no findings
    });

    const result = await scanRepo(TARGET);

    // Only files with findings are listed, in alphabetical order.
    expect(result.files.map((file) => file.path)).toEqual(["src/a.js", "src/b.js"]);
    expect(result.summary).toEqual({
      totalFindings: 3,
      byKind: { removed: 2, behavior: 1 },
      byRule: { R1: 1, C3: 1, R7: 1 },
      filesScanned: 3,
      filesWithFindings: 2,
      filesSkipped: 0,
    });
    // The commit info is copied into the result, and "" means "whole repo".
    expect(result).toMatchObject({ owner: "o", repo: "r", sha: "commit1", folder: "", truncated: false });
  });

  it("skips files that are too broken to parse, instead of failing the whole scan", async () => {
    mockRepo({ "ok.js": `app.del("/x", h);`, "broken.js": `app.get(` });

    const result = await scanRepo(TARGET);

    expect(result.skipped).toEqual([{ path: "broken.js", reason: "parse-error" }]);
    expect(result.summary).toMatchObject({ filesScanned: 1, filesSkipped: 1, totalFindings: 1 });
  });

  it("skips a file that fails to download, without failing the whole scan", async () => {
    hideErrorLogs();
    mockRepo({ "a.js": `app.del("/x", h);`, "b.js": "" }, ["b.js"]);

    const result = await scanRepo(TARGET);

    expect(result.skipped).toEqual([{ path: "b.js", reason: "download-error" }]);
    expect(result.summary.totalFindings).toBe(1); // a.js was still scanned
  });

  it("stops the whole scan on a rate limit, because every later file would fail too", async () => {
    mockRepo({ "a.js": `app.del("/x", h);` });
    vi.spyOn(octokit.rest.git, "getBlob").mockRejectedValue(githubError(429));

    await expect(scanRepo(TARGET)).rejects.toMatchObject({ status: 429 });
  });

  it("says clearly when a folder has no code files (usually a typo)", async () => {
    mockRepo({ "src/app.js": `app.del("/x", h);` });

    // "Src/" with a capital S doesn't match "src/": folder names are case-sensitive.
    await expect(scanRepo(TARGET, "Src/")).rejects.toThrow(ScanError);
    await expect(scanRepo(TARGET, "Src/")).rejects.toMatchObject({ status: 422 });
    await expect(scanRepo(TARGET, "Src/")).rejects.toThrow(`"Src/"`);
  });

  it("only scans the chosen folder", async () => {
    mockRepo({ "src/app.js": `app.del("/x", h);`, "scripts/old.js": `app.del("/y", h);` });

    const result = await scanRepo(TARGET, "src/");

    expect(result.files.map((file) => file.path)).toEqual(["src/app.js"]);
    expect(result.folder).toBe("src/");
  });
});
