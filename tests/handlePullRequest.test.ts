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
vi.mock("@/lib/webhook/records", () => ({ markOurCommit: vi.fn(), hasNewerRun: vi.fn() }));

import { computeFixes, type ComputedFixes } from "@/lib/fixes/computeFixes";
import { REVIEW_INTRO } from "@/lib/fixes/prContent";
import { REVIEW_REASONS } from "@/lib/fixes/safeRules";
import { getFindingKey } from "@/lib/fixes/types";
import { getInstallationOctokit } from "@/lib/githubApp";
import { findReport, saveReport, type SavedReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { scanRepo } from "@/lib/scanRepo";
import { COMMENT_MARKER } from "@/lib/webhook/comment";
import { handlePullRequest } from "@/lib/webhook/handlePullRequest";
import type { PullRequestEvent } from "@/lib/webhook/payload";
import { PUSH_REASONS } from "@/lib/webhook/pushFixes";
import { hasNewerRun, markOurCommit } from "@/lib/webhook/records";
import { CONFIG_NOTES, CONFIG_PATH } from "@/lib/webhook/repoConfig";
import type { Finding } from "@/lib/scanner";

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
  repository: { name: "r", owner: { login: "o" }, private: false, default_branch: "main" },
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

// The text of .github/upgradelens.yml, or null when the repo has no such file.
let settingsFile: string | null = null;

// The installation's Octokit. package.json is "^4.18.2" at the base and "^5.1.0" at the head.
const makeOctokit = (comments: { id: number; body: string; user: { login: string } }[] = []) => ({
  rest: {
    repos: {
      getContent: vi.fn(async ({ ref, path }: { ref: string; path: string }) => {
        if (path === CONFIG_PATH) {
          if (settingsFile === null) throw notFound();
          return { data: { type: "file", size: settingsFile.length, content: Buffer.from(settingsFile).toString("base64") } };
        }
        return packageFile(ref === BASE ? "^4.18.2" : "^5.1.0");
      }),
    },
    git: {
      getRef: vi.fn().mockResolvedValue({ data: { object: { sha: HEAD } } }),
      getTree: vi.fn().mockResolvedValue({ data: { tree: [] } }),
    },
    issues: {
      listComments: vi.fn(),
      createComment: vi.fn().mockResolvedValue({}),
      updateComment: vi.fn().mockResolvedValue({}),
    },
  },
  paginate: vi.fn().mockResolvedValue(comments),
  graphql: vi.fn(),
});

let gh = makeOctokit();

beforeEach(() => {
  settingsFile = null;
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
    const outcome = await handlePullRequest(makeEvent({ repository: { name: "r", owner: { login: "o" }, private: true, default_branch: "main" } }));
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

describe("pushing the safe fixes to the PR branch (B2)", () => {
  const NEW = "c".repeat(40);
  const finding = (file: string, line: number, ruleId: string, code: string): Finding => ({
    ruleId, file, line, column: 0, code, fix: null, message: "m", confidence: "high",
  });
  const fixed = finding("app.js", 3, "R1", 'app.del("/x", h);');
  const review = finding("app.js", 5, "R3", 'req.param("id")');
  const inScript = finding("bin/cli.js", 2, "R1", 'app.del("/y", h);');

  const REPORT_B2: SavedReport = {
    ...REPORT,
    files: [
      { path: "app.js", findings: [fixed, review] },
      { path: "bin/cli.js", findings: [inScript] },
    ],
  };

  // app.js is a normal file; bin/cli.js is executable, so it is never changed.
  const COMPUTED: ComputedFixes = {
    response: {
      files: [
        {
          path: "app.js", diff: "x", appliedCount: 1,
          applied: [{ key: getFindingKey(fixed), diff: "", fixedCode: 'app.delete("/x", h);' }],
          skipped: [{ key: getFindingKey(review), reason: REVIEW_REASONS.ruleNeverAutoFixed }],
        },
        {
          path: "bin/cli.js", diff: "x", appliedCount: 1,
          applied: [{ key: getFindingKey(inScript), diff: "", fixedCode: 'app.delete("/y", h);' }],
          skipped: [],
        },
      ],
      patch: "",
      summary: { autoFixable: 2, needsReview: 1 },
    },
    changedFiles: [
      { path: "app.js", oldContent: "old app", newContent: "new app" },
      { path: "bin/cli.js", oldContent: "old cli", newContent: "new cli" },
    ],
  };

  const branchMovedError = () =>
    Object.assign(new Error("Request failed due to following response errors"), {
      name: "GraphqlResponseError",
      errors: [{ message: `Expected branch to point to "${HEAD}" but it did not. Pull and try again.` }],
    });

  beforeEach(() => {
    vi.mocked(findReport).mockResolvedValue(REPORT_B2);
    vi.mocked(computeFixes).mockResolvedValue(COMPUTED);
    gh.rest.git.getTree.mockResolvedValue({
      data: { tree: [{ path: "app.js", mode: "100644" }, { path: "bin/cli.js", mode: "100755" }] },
    });
    gh.graphql.mockResolvedValue({ createCommitOnBranch: { commit: { oid: NEW } } });
  });

  it("pushes ONE commit onto the PR branch, only if it still points at the scanned commit", async () => {
    expect(await handlePullRequest(makeEvent())).toBe("pushed");

    expect(gh.rest.git.getTree).toHaveBeenCalledWith({ owner: "o", repo: "r", tree_sha: HEAD, recursive: "true" });
    expect(gh.graphql).toHaveBeenCalledTimes(1);
    const { input } = gh.graphql.mock.calls[0][1];
    expect(input.branch).toEqual({ repositoryNameWithOwner: "o/r", branchName: "deps/express-5" });
    expect(input.expectedHeadOid).toBe(HEAD);
    expect(input.message.headline).toBe("Fix 1 Express 5 breaking change (UpgradeLens)");
    // Only the normal file. The executable one is left out.
    expect(input.fileChanges.additions).toEqual([{ path: "app.js", contents: Buffer.from("new app").toString("base64") }]);
  });

  it("saves our commit's sha, so its own webhook is ignored", async () => {
    await handlePullRequest(makeEvent());
    expect(markOurCommit).toHaveBeenCalledWith({ owner: "o", repo: "r", prNumber: 12, headSha: HEAD }, NEW);
  });

  it("the comment says what was pushed and lists what needs review", async () => {
    await handlePullRequest(makeEvent());
    const body = postedBody();
    expect(body).toContain(`✅ Pushed 1 commit with 1 fix ([\`ccccccc\`](https://github.com/o/r/commit/${NEW}))`);
    expect(body).toContain("#### ⚠️ Needs your review (2)");
    expect(body).toContain(REVIEW_INTRO);
    // The generic reason is only in the intro; specific reasons stay on their line.
    expect(body).not.toContain(REVIEW_REASONS.ruleNeverAutoFixed);
    expect(body).toMatch(/app\.js:5`\]\([^)]+\) · \*\*R3\*\*/);
    expect(body).toMatch(/bin\/cli\.js:2`.*This file is executable/);
  });

  it("forks: comment only, nothing is pushed", async () => {
    const event = makeEvent({
      pull_request: {
        head: { sha: HEAD, ref: "patch-1", repo: { full_name: "someone/r" } },
        base: { sha: BASE, ref: "main", repo: { full_name: "o/r" } },
      },
    });
    expect(await handlePullRequest(event)).toBe("commented");
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(postedBody()).not.toContain("Pushed");
  });

  it("private repos: nothing is pushed", async () => {
    await handlePullRequest(makeEvent({ repository: { name: "r", owner: { login: "o" }, private: true, default_branch: "main" } }));
    expect(gh.graphql).not.toHaveBeenCalled();
  });

  it("never pushes to the default branch", async () => {
    const event = makeEvent({
      pull_request: {
        head: { sha: HEAD, ref: "main", repo: { full_name: "o/r" } },
        base: { sha: BASE, ref: "release", repo: { full_name: "o/r" } },
      },
    });
    expect(await handlePullRequest(event)).toBe("commented");
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(postedBody()).toContain(`didn't push its 2 safe fixes. ${PUSH_REASONS.defaultBranch}`);
  });

  it("no safe fixes: nothing is pushed and the comment says nothing about pushing", async () => {
    vi.mocked(computeFixes).mockResolvedValue({
      ...COMPUTED,
      response: { ...COMPUTED.response, summary: { autoFixable: 0, needsReview: 3 } },
    });
    expect(await handlePullRequest(makeEvent())).toBe("commented");
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(postedBody()).not.toMatch(/Pushed|didn't push/);
  });

  it("only executables or symlinks to fix: nothing is pushed, and it says why", async () => {
    gh.rest.git.getTree.mockResolvedValue({ data: { tree: [{ path: "app.js", mode: "120000" }] } });
    await handlePullRequest(makeEvent());
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(postedBody()).toContain(PUSH_REASONS.nothingToCommit);
  });

  it("branch moved: nothing is pushed and the comment says so", async () => {
    gh.graphql.mockRejectedValue(branchMovedError());
    expect(await handlePullRequest(makeEvent())).toBe("branch-moved");
    expect(markOurCommit).not.toHaveBeenCalled();
    expect(postedBody()).toContain("got a new commit while UpgradeLens was working, so it didn't push its 2 safe fixes");
  });

  it("branch moved and a newer commit has its own run: the comment is left to that run", async () => {
    gh.graphql.mockRejectedValue(branchMovedError());
    vi.mocked(hasNewerRun).mockResolvedValue(true);
    expect(await handlePullRequest(makeEvent())).toBe("branch-moved");
    expect(gh.rest.issues.createComment).not.toHaveBeenCalled();
    expect(gh.rest.issues.updateComment).not.toHaveBeenCalled();
  });

  it("a branch protection rule blocks the push: the comment explains it", async () => {
    gh.graphql.mockRejectedValue(new Error("Repository rule violations found. Changes must be made through a pull request."));
    expect(await handlePullRequest(makeEvent())).toBe("commented");
    expect(postedBody()).toContain(PUSH_REASONS.protected);
  });

  it("another GitHub error: logged without secrets, and the comment still goes out", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    gh.graphql.mockRejectedValue(new Error("Something went wrong"));
    expect(await handlePullRequest(makeEvent())).toBe("commented");
    expect(postedBody()).toContain(PUSH_REASONS.github);
    expect(log).toHaveBeenCalledWith("Webhook: couldn't push fixes:", "Something went wrong");
  });

  it("if saving our sha fails, the push still counts and the comment goes out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(markOurCommit).mockRejectedValue(new Error("db down"));
    expect(await handlePullRequest(makeEvent())).toBe("pushed");
    expect(postedBody()).toContain("✅ Pushed 1 commit");
  });

  describe("settings in .github/upgradelens.yml (B3)", () => {
    it("is read at the PR's head commit", async () => {
      await handlePullRequest(makeEvent());
      expect(gh.rest.repos.getContent).toHaveBeenCalledWith({ owner: "o", repo: "r", path: CONFIG_PATH, ref: HEAD });
    });

    it("autofix: false → comment only, and it says how to turn auto-fixes on", async () => {
      settingsFile = "autofix: false\n";
      expect(await handlePullRequest(makeEvent())).toBe("commented");
      expect(gh.rest.git.getTree).not.toHaveBeenCalled();
      expect(gh.graphql).not.toHaveBeenCalled();
      expect(markOurCommit).not.toHaveBeenCalled();
      const body = postedBody();
      expect(body).toContain("Auto-fixes are turned off for this repo (`autofix: false` in `.github/upgradelens.yml`)");
      expect(body).toContain("didn't push its 2 safe fixes. To turn them on, set `autofix: true` or delete that line.");
      expect(body).not.toContain("Pushed");
    });

    it("autofix: true → pushes as usual", async () => {
      settingsFile = "autofix: true\n";
      expect(await handlePullRequest(makeEvent())).toBe("pushed");
    });

    it("an invalid file → the defaults (push) plus a short note", async () => {
      settingsFile = "autofx: false\n"; // a typo
      expect(await handlePullRequest(makeEvent())).toBe("pushed");
      const body = postedBody();
      expect(body).toContain("✅ Pushed 1 commit");
      expect(body).toContain(`⚠️ ${CONFIG_NOTES.invalid}`);
    });

    it("GitHub can't read the file → no push, to be safe, with a note", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const read = gh.rest.repos.getContent.getMockImplementation();
      gh.rest.repos.getContent.mockImplementation(async (args: { ref: string; path: string }) => {
        if (args.path === CONFIG_PATH) throw new Error("Server Error");
        return read!(args);
      });
      expect(await handlePullRequest(makeEvent())).toBe("commented");
      expect(gh.graphql).not.toHaveBeenCalled();
      const body = postedBody();
      expect(body).toContain(CONFIG_NOTES.unreadable);
      expect(body).not.toContain("turned off");
    });

    it("forks: the settings file isn't read (nothing is pushed anyway)", async () => {
      const event = makeEvent({
        pull_request: {
          head: { sha: HEAD, ref: "patch-1", repo: { full_name: "someone/r" } },
          base: { sha: BASE, ref: "main", repo: { full_name: "o/r" } },
        },
      });
      await handlePullRequest(event);
      const paths = gh.rest.repos.getContent.mock.calls.map((call) => call[0].path);
      expect(paths).not.toContain(CONFIG_PATH);
    });
  });
});
