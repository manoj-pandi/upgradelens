import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";
import { MAX_FILES, fetchFileAtCommit, isCodeFile, listCodeFiles, octokit, parseRepoUrl, toUserError } from "@/lib/github";

const githubError = (status: number, message = "error", headers: Record<string, string> = {}) =>
  new RequestError(message, status, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status, url: "https://api.github.com/x", headers, data: {} },
  });

const mockTree = (tree: { path: string; type?: string; size?: number }[], truncated = false) => {
  const entries = tree.map((entry, i) => ({ type: "blob", size: 100, sha: `sha${i}`, ...entry }));
  vi.spyOn(octokit.rest.git, "getTree").mockResolvedValue({ data: { tree: entries, truncated } } as never);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseRepoUrl", () => {
  it("reads the owner and repo", () => {
    expect(parseRepoUrl("https://github.com/expressjs/express")).toEqual({ owner: "expressjs", repo: "express" });
  });

  it("ignores a trailing slash and .git", () => {
    expect(parseRepoUrl("https://github.com/a/b/")).toEqual({ owner: "a", repo: "b" });
    expect(parseRepoUrl("https://github.com/a/b.git")).toEqual({ owner: "a", repo: "b" });
  });
});

describe("isCodeFile", () => {
  it("keeps code files", () => {
    for (const path of ["a.js", "src/b.ts", "c.tsx", "d.mjs", "e.cjs", "f.mts", "g.cts", "h.jsx"]) {
      expect(isCodeFile(path)).toBe(true);
    }
  });

  it("skips other files, minified files, and skipped folders", () => {
    for (const path of ["README.md", "a.json", "app.min.js", "node_modules/x/index.js", "src/dist/a.js", ".next/b.js"]) {
      expect(isCodeFile(path)).toBe(false);
    }
  });

  it("only skips whole folder names, not names that contain them", () => {
    expect(isCodeFile("src/builder/a.js")).toBe(true);
  });
});

describe("listCodeFiles", () => {
  it("keeps only code files, and only files (not folders)", async () => {
    mockTree([{ path: "src", type: "tree" }, { path: "src/app.js" }, { path: "README.md" }, { path: "node_modules/x.js" }]);
    const { files, truncated } = await listCodeFiles("o", "r", "sha");
    expect(files.map((f) => f.path)).toEqual(["src/app.js"]);
    expect(truncated).toBe(false);
  });

  it("keeps only files inside the chosen folder", async () => {
    mockTree([{ path: "src/a.js" }, { path: "srcx/b.js" }, { path: "lib/c.js" }]);
    const { files } = await listCodeFiles("o", "r", "sha", "src/");
    expect(files.map((f) => f.path)).toEqual(["src/a.js"]);
  });

  it("skips files over 200 KB", async () => {
    mockTree([{ path: "small.js", size: 1000 }, { path: "huge.js", size: 300 * 1024 }]);
    const { files } = await listCodeFiles("o", "r", "sha");
    expect(files.map((f) => f.path)).toEqual(["small.js"]);
  });

  it("stops at MAX_FILES and says the list was cut", async () => {
    mockTree(Array.from({ length: MAX_FILES + 5 }, (_, i) => ({ path: `f${i}.js` })));
    const { files, truncated } = await listCodeFiles("o", "r", "sha");
    expect(files).toHaveLength(MAX_FILES);
    expect(truncated).toBe(true);
  });

  it("passes on GitHub's own truncated flag", async () => {
    mockTree([{ path: "a.js" }], true);
    expect((await listCodeFiles("o", "r", "sha")).truncated).toBe(true);
  });
});

describe("toUserError", () => {
  it("explains a missing or private repo", () => {
    expect(toUserError(githubError(404))).toBe("Repo not found, or it's private.");
  });

  it("explains the rate limit (429, or 403 with no requests left)", () => {
    const rateLimit = "GitHub's rate limit was reached. Please try again in a few minutes.";
    expect(toUserError(githubError(429))).toBe(rateLimit);
    expect(toUserError(githubError(403, "error", { "x-ratelimit-remaining": "0" }))).toBe(rateLimit);
    expect(toUserError(githubError(403, "You have exceeded a secondary rate limit"))).toBe(rateLimit);
  });

  it("explains an empty repo (GitHub answers 409)", () => {
    expect(toUserError(githubError(409))).toBe("This repo is empty.");
  });

  it("uses a general message for anything else", () => {
    expect(toUserError(githubError(500))).toBe("Couldn't read this repo from GitHub.");
    expect(toUserError(new Error("network down"))).toBe("Couldn't read this repo from GitHub.");
  });
});

describe("fetchFileAtCommit", () => {
  const SHA = "a".repeat(40);
  const base64 = (text: string) => Buffer.from(text).toString("base64");

  it("reads the file through the contents API at that exact commit", async () => {
    const getContent = vi
      .spyOn(octokit.rest.repos, "getContent")
      .mockResolvedValue({ data: { type: "file", content: base64("app.del('/x', h);"), sha: "blob1" } } as never);

    await expect(fetchFileAtCommit("o", "r", SHA, "src/app.js")).resolves.toBe("app.del('/x', h);");
    expect(getContent).toHaveBeenCalledWith({ owner: "o", repo: "r", path: "src/app.js", ref: SHA });
  });

  it("falls back to the blob from the commit's tree when content is missing (files over 1 MB)", async () => {
    vi.spyOn(octokit.rest.repos, "getContent").mockResolvedValue({ data: { type: "file", content: "", sha: "x" } } as never);
    mockTree([{ path: "other.js" }, { path: "src/big.js" }]);
    const getBlob = vi
      .spyOn(octokit.rest.git, "getBlob")
      .mockResolvedValue({ data: { encoding: "base64", content: base64("big file") } } as never);

    await expect(fetchFileAtCommit("o", "r", SHA, "src/big.js")).resolves.toBe("big file");
    expect(getBlob).toHaveBeenCalledWith({ owner: "o", repo: "r", file_sha: "sha1" });
  });

  it("also falls back when the contents API fails", async () => {
    vi.spyOn(octokit.rest.repos, "getContent").mockRejectedValue(githubError(403, "too large"));
    mockTree([{ path: "a.js" }]);
    vi.spyOn(octokit.rest.git, "getBlob").mockResolvedValue({ data: { encoding: "base64", content: base64("A") } } as never);

    await expect(fetchFileAtCommit("o", "r", SHA, "a.js")).resolves.toBe("A");
  });

  it("throws when both ways fail", async () => {
    vi.spyOn(octokit.rest.repos, "getContent").mockRejectedValue(githubError(404));
    mockTree([{ path: "other.js" }]);

    await expect(fetchFileAtCommit("o", "r", SHA, "a.js")).rejects.toThrow();
  });

  it("passes a rate-limit error on right away, without trying the fallback", async () => {
    vi.spyOn(octokit.rest.repos, "getContent").mockRejectedValue(githubError(403, "rate limit", { "x-ratelimit-remaining": "0" }));
    const getTree = vi.spyOn(octokit.rest.git, "getTree");

    await expect(fetchFileAtCommit("o", "r", SHA, "a.js")).rejects.toBeInstanceOf(RequestError);
    expect(getTree).not.toHaveBeenCalled();
  });
});
