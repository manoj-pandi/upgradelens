import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";

// No real GitHub, MongoDB or scanning: everything below is mocked.
vi.mock("@/lib/githubApp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/githubApp")>()),
  getInstallationOctokit: vi.fn(),
}));
vi.mock("@/lib/reports", () => ({ findReport: vi.fn(), saveReport: vi.fn() }));
vi.mock("@/lib/scanRepo", () => ({ scanRepo: vi.fn() }));
vi.mock("@/lib/fixes/computeFixes", () => ({ computeFixes: vi.fn() }));

import { computeFixes } from "@/lib/fixes/computeFixes";
import { getInstallationOctokit } from "@/lib/githubApp";
import { findReport, saveReport, type SavedReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { scanRepo } from "@/lib/scanRepo";
import { COMMENT_MARKER } from "@/lib/webhook/comment";
import { handlePullRequest } from "@/lib/webhook/handlePullRequest";
import type { PullRequestEvent } from "@/lib/webhook/payload";

const HEAD = "a".repeat(40);
const BASE = "b".repeat(40);
const BOT = "upgradelens-test[bot]";

const makeEvent = (overrides: Partial<PullRequestEvent> = {}): PullRequestEvent => ({
  action: "opened",
  number: 12,
  pull_request: {
    head: { sha: HEAD, ref: "deps/express-5", repo: { full_name: "o/r" } },
    base: { sha: BASE, ref: "main", repo: { full_name: "o/r" } },
  },
  repository: { name: "r", owner: { login: "o" }, private: false },
  installation: { id: 99 },
  sender: { login: "someone" },
  ...overrides,
});

const REPORT: SavedReport = {
  id: "0123456789abcdef01234567", owner: "o", repo: "r", branch: "deps/express-5", sha: HEAD, folder: "",
  files: [], skipped: [],
  summary: { totalFindings: 16, byKind: { removed: 10, behavior: 6 }, byRule: {}, filesScanned: 6, filesWithFindings: 5, filesSkipped: 0 },
  truncated: false, durationMs: 1, createdAt: "2026-01-01T00:00:00.000Z",
};

const notFound = () =>
  new RequestError("Not Found", 404, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status: 404, url: "https://api.github.com/x", headers: {}, data: {} },
  });

const packageFile = (express: string) => ({
  data: { type: "file", content: Buffer.from(JSON.stringify({ dependencies: { express } })).toString("base64") },
});

// The installation's Octokit. package.json is "^4.18.2" at the base and "^5.1.0" at the head.
const makeOctokit = (comments: { id: number; body: string; user: { login: string } }[] = []) => ({
  rest: {
    repos: {
      getContent: vi.fn(async ({ ref }: { ref: string }) => packageFile(ref === BASE ? "^4.18.2" : "^5.1.0")),
    },
    git: { getRef: vi.fn().mockResolvedValue({ data: { object: { sha: HEAD } } }) },
    issues: {
      listComments: vi.fn(),
      createComment: vi.fn().mockResolvedValue({}),
      updateComment: vi.fn().mockResolvedValue({}),
    },
  },
  paginate: vi.fn().mockResolvedValue(comments),
});

let gh = makeOctokit();

beforeEach(() => {
  vi.stubEnv("GH_APP_SLUG", "upgradelens-test");
  gh = makeOctokit();
  vi.mocked(getInstallationOctokit).mockImplementation(async () => gh as never);
  vi.mocked(findReport).mockResolvedValue(REPORT);
  vi.mocked(computeFixes).mockResolvedValue({
    response: { files: [], patch: "", summary: { autoFixable: 7, needsReview: 9 } },
    changedFiles: [],
  });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

const postedBody = (): string => gh.rest.issues.createComment.mock.calls[0][0].body;

describe("handlePullRequest", () => {
  it("uses the installation id from the (verified) event", async () => {
    await handlePullRequest(makeEvent());
    expect(getInstallationOctokit).toHaveBeenCalledWith(99);
  });

  it("private repo: one short comment, nothing else", async () => {
    const outcome = await handlePullRequest(makeEvent({ repository: { name: "r", owner: { login: "o" }, private: true } }));
    expect(outcome).toBe("private");
    expect(postedBody()).toContain("doesn't check private repositories");
    expect(gh.rest.repos.getContent).not.toHaveBeenCalled();
    expect(scanRepo).not.toHaveBeenCalled();
  });

  it("not an upgrade (4 → 4): no comment, no scan", async () => {
    gh.rest.repos.getContent.mockImplementation(async () => packageFile("^4.21.0"));
    expect(await handlePullRequest(makeEvent())).toBe("not-an-upgrade");
    expect(gh.rest.issues.createComment).not.toHaveBeenCalled();
    expect(scanRepo).not.toHaveBeenCalled();
  });

  it("no root package.json: not an upgrade", async () => {
    gh.rest.repos.getContent.mockRejectedValue(notFound());
    expect(await handlePullRequest(makeEvent())).toBe("not-an-upgrade");
  });

  it("reads the ROOT package.json at the base and head commits", async () => {
    await handlePullRequest(makeEvent());
    expect(gh.rest.repos.getContent).toHaveBeenCalledWith({ owner: "o", repo: "r", path: "package.json", ref: BASE });
    expect(gh.rest.repos.getContent).toHaveBeenCalledWith({ owner: "o", repo: "r", path: "package.json", ref: HEAD });
  });

  it("upgrade: posts one comment with the marker, counts and report link", async () => {
    expect(await handlePullRequest(makeEvent())).toBe("commented");
    const body = postedBody();
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain("upgrades Express from `^4.18.2` to `^5.1.0`");
    expect(body).toContain("| Breaking changes | **16** in 5 files |");
    expect(body).toContain("| 🔧 Safe auto-fixes available | 7 |");
    expect(body).toContain("https://upgradelens.vercel.app/report/0123456789abcdef01234567");
    expect(body).not.toContain("fork");
    expect(gh.rest.issues.updateComment).not.toHaveBeenCalled();
  });

  it("scans and saves the head commit when there is no report yet", async () => {
    vi.mocked(findReport).mockResolvedValueOnce(null).mockResolvedValueOnce(REPORT);
    vi.mocked(scanRepo).mockResolvedValue(REPORT);
    await handlePullRequest(makeEvent());
    expect(scanRepo).toHaveBeenCalledWith({ owner: "o", repo: "r", branch: "deps/express-5", sha: HEAD });
    expect(saveReport).toHaveBeenCalledWith(REPORT);
  });

  it("updates OUR comment (marker + our bot), never someone else's", async () => {
    gh = makeOctokit([
      { id: 1, body: `${COMMENT_MARKER} copied by a person`, user: { login: "someone" } },
      { id: 2, body: "Our bot, but not our marker", user: { login: BOT } },
      { id: 3, body: `${COMMENT_MARKER}\nold text`, user: { login: BOT } },
    ]);
    await handlePullRequest(makeEvent());
    expect(gh.rest.issues.createComment).not.toHaveBeenCalled();
    expect(gh.rest.issues.updateComment).toHaveBeenCalledTimes(1);
    expect(gh.rest.issues.updateComment.mock.calls[0][0].comment_id).toBe(3);
  });

  it("a comment with only the marker but another author leads to a new comment", async () => {
    gh = makeOctokit([{ id: 1, body: `${COMMENT_MARKER} copied`, user: { login: "someone" } }]);
    await handlePullRequest(makeEvent());
    expect(gh.rest.issues.createComment).toHaveBeenCalledTimes(1);
    expect(gh.rest.issues.updateComment).not.toHaveBeenCalled();
  });

  describe("pull requests from forks", () => {
    const forkEvent = () =>
      makeEvent({
        pull_request: {
          head: { sha: HEAD, ref: "patch-1", repo: { full_name: "someone/r" } },
          base: { sha: BASE, ref: "main", repo: { full_name: "o/r" } },
        },
      });

    it("reads the commit through refs/pull/<n>/head and only comments", async () => {
      expect(await handlePullRequest(forkEvent())).toBe("commented");
      expect(gh.rest.git.getRef).toHaveBeenCalledWith({ owner: "o", repo: "r", ref: "pull/12/head" });
      // Everything is read from the BASE repo, never from the fork.
      for (const call of gh.rest.repos.getContent.mock.calls) {
        expect(call[0]).toMatchObject({ owner: "o", repo: "r" });
      }
      expect(postedBody()).toContain("comes from a fork, so UpgradeLens only comments");
    });

    it("stops if the fork's PR moved on to a newer commit", async () => {
      gh.rest.git.getRef.mockResolvedValue({ data: { object: { sha: "c".repeat(40) } } });
      expect(await handlePullRequest(forkEvent())).toBe("fork-moved");
      expect(gh.rest.issues.createComment).not.toHaveBeenCalled();
    });
  });

  it("a scan problem we can explain goes into the comment", async () => {
    vi.mocked(findReport).mockResolvedValue(null);
    vi.mocked(scanRepo).mockRejectedValue(new ScanError("No JavaScript or TypeScript files found in this repo.", 422));
    expect(await handlePullRequest(makeEvent())).toBe("scan-error");
    expect(postedBody()).toContain("couldn't scan commit `aaaaaaa`: No JavaScript or TypeScript files found");
  });

  it("other errors are thrown (and logged by the route), with no comment", async () => {
    vi.mocked(findReport).mockRejectedValue(new Error("db down"));
    await expect(handlePullRequest(makeEvent())).rejects.toThrow("db down");
    expect(gh.rest.issues.createComment).not.toHaveBeenCalled();
  });

  it("still comments when the fixes can't be worked out", async () => {
    vi.mocked(computeFixes).mockRejectedValue(new Error("oops"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await handlePullRequest(makeEvent())).toBe("commented");
    expect(postedBody()).not.toContain("Safe auto-fixes available");
  });
});
