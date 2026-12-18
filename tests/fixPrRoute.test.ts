import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";

// Everything that would talk to GitHub or MongoDB is mocked: no real calls.
const publicGitHub = vi.hoisted(() => ({ reposGet: vi.fn() }));

vi.mock("@/lib/reports", () => ({ findReport: vi.fn() }));
vi.mock("@/lib/scanLimit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scanLimit")>()),
  checkRateLimit: vi.fn(),
}));
vi.mock("@/lib/github", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/github")>()),
  fetchFileAtCommit: vi.fn(),
  octokit: { rest: { repos: { get: publicGitHub.reposGet } } },
}));
vi.mock("@/lib/githubApp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/githubApp")>()),
  isGitHubAppConfigured: vi.fn(),
  getInstallationId: vi.fn(),
  getInstallationOctokit: vi.fn(),
}));

import { POST } from "@/app/api/fix/pr/route";
import { buildPrTitle } from "@/lib/fixes/prContent";
import { fetchFileAtCommit } from "@/lib/github";
import { getInstallationId, getInstallationOctokit, isGitHubAppConfigured } from "@/lib/githubApp";
import { REVIEW_REASONS } from "@/lib/fixes/safeRules";
import { MESSAGES } from "@/lib/openFixPr";
import { findReport, type SavedReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { checkRateLimit } from "@/lib/scanLimit";
import { scanFile } from "@/lib/scanner";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const BRANCH = "upgradelens/express-5-0123456";

// Real code, scanned by the real scanner, so the findings and fixes are real.
const FILES: Record<string, string> = {
  "app.js": `app.del("/x", h);\napp.get("/y", (req, res) => {\n  const id = req.param("id");\n  res.send(404);\n});\n`,
  "bin/cli.js": `app.del("/z", h);\n`, // executable: must be left out
  "review-only.js": `app.get("/y", (req, res) => res.send(req.param("id")));\n`,
};

const makeReport = (paths: string[]): SavedReport => {
  const files = paths.map((path) => ({ path, findings: scanFile(FILES[path], path) }));
  const total = files.reduce((sum, file) => sum + file.findings.length, 0);
  return {
    id: "0123456789abcdef01234567", owner: "o", repo: "r", branch: "main", sha: SHA, folder: "", files, skipped: [],
    summary: { totalFindings: total, byKind: { removed: total, behavior: 0 }, byRule: {}, filesScanned: files.length, filesWithFindings: files.length, filesSkipped: 0 },
    truncated: false, durationMs: 1, createdAt: "2026-01-01T00:00:00.000Z",
  };
};

const githubError = (status: number, message = "error", headers: Record<string, string> = {}) =>
  new RequestError(message, status, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status, url: "https://api.github.com/x", headers, data: {} },
  });

// A stand-in for the installation's Octokit, with "happy path" answers by default.
const makeOctokit = () => ({
  rest: {
    pulls: {
      list: vi.fn().mockResolvedValue({ data: [] }),
      create: vi.fn().mockResolvedValue({ data: { number: 7, html_url: "https://github.com/o/r/pull/7" } }),
    },
    git: {
      getRef: vi.fn().mockRejectedValue(githubError(404)),
      getTree: vi.fn().mockResolvedValue({
        data: {
          tree: [
            { path: "app.js", mode: "100644" },
            { path: "bin/cli.js", mode: "100755" },
            { path: "review-only.js", mode: "100644" },
          ],
        },
      }),
      createRef: vi.fn().mockResolvedValue({}),
      deleteRef: vi.fn().mockResolvedValue({}),
    },
  },
  graphql: vi.fn().mockResolvedValue({ createCommitOnBranch: { commit: { oid: "f".repeat(40) } } }),
});

let gh = makeOctokit();

const callRoute = async (body: unknown) => {
  const bodyText = typeof body === "string" ? body : JSON.stringify(body);
  const request = new Request("http://localhost/api/fix/pr", { method: "POST", headers: { "Content-Type": "application/json" }, body: bodyText });
  const response = await POST(request);
  return { status: response.status, json: await response.json() };
};

const VALID = { owner: "o", repo: "r", commitSha: SHA };

beforeEach(() => {
  vi.stubEnv("GH_APP_SLUG", "upgradelens-test");
  gh = makeOctokit();
  vi.mocked(isGitHubAppConfigured).mockReturnValue(true);
  vi.mocked(getInstallationId).mockResolvedValue(42);
  vi.mocked(getInstallationOctokit).mockResolvedValue(gh as never);
  vi.mocked(findReport).mockResolvedValue(makeReport(["app.js", "bin/cli.js", "review-only.js"]));
  vi.mocked(fetchFileAtCommit).mockImplementation(async (_owner, _repo, _sha, path) => FILES[path]);
  publicGitHub.reposGet.mockResolvedValue({ data: { private: false, archived: false, default_branch: "trunk" } });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/fix/pr: refusals", () => {
  it("400: invalid body", async () => {
    expect((await callRoute("not json")).status).toBe(400);
    expect((await callRoute({ ...VALID, commitSha: "abc" })).status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it("503: the GitHub App isn't set up on this server", async () => {
    vi.mocked(isGitHubAppConfigured).mockReturnValue(false);
    expect((await callRoute(VALID)).status).toBe(503);
  });

  it("429: the visitor hit the hourly PR limit", async () => {
    vi.mocked(checkRateLimit).mockRejectedValue(new ScanError("Too many", 429));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(429);
    expect(json.error).toBe("Too many");
    expect(checkRateLimit).toHaveBeenCalledWith(expect.any(String), "pr");
    expect(publicGitHub.reposGet).not.toHaveBeenCalled();
  });

  it("403: private repos are refused, before any app access", async () => {
    publicGitHub.reposGet.mockResolvedValue({ data: { private: true, archived: false, default_branch: "main" } });
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(403);
    expect(json.error).toBe(MESSAGES.privateRepo);
    expect(getInstallationId).not.toHaveBeenCalled();
  });

  it("403: a repo our token can't see is treated as private", async () => {
    publicGitHub.reposGet.mockRejectedValue(githubError(404));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(403);
    expect(json.error).toBe(MESSAGES.privateRepo);
  });

  it("409: archived repo", async () => {
    publicGitHub.reposGet.mockResolvedValue({ data: { private: false, archived: true, default_branch: "main" } });
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(409);
    expect(json.error).toBe(MESSAGES.archived);
  });

  it("404: the commit was never scanned", async () => {
    vi.mocked(findReport).mockResolvedValue(null);
    expect((await callRoute(VALID)).status).toBe(404);
  });

  it("403 + installUrl: the app isn't installed on the repo", async () => {
    vi.mocked(getInstallationId).mockResolvedValue(null);
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(403);
    expect(json.error).toBe(MESSAGES.notInstalled);
    // GitHub sends the visitor back to the same report afterwards.
    expect(json.installUrl).toBe(
      "https://github.com/apps/upgradelens-test/installations/new?state=%2Freport%2F0123456789abcdef01234567",
    );
    expect(fetchFileAtCommit).not.toHaveBeenCalled();
  });

  it("403 + installUrl: the app was removed while opening the PR", async () => {
    vi.mocked(getInstallationOctokit).mockRejectedValue(githubError(404));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(403);
    expect(json.installUrl).toContain("installations/new");
  });

  it("400: the report has no safe fixes", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport(["review-only.js"]));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(400);
    expect(json.error).toBe(MESSAGES.noSafeFixes);
    expect(getInstallationOctokit).not.toHaveBeenCalled();
  });

  it("400: every fixable file is executable, so nothing can be committed", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport(["bin/cli.js"]));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(400);
    expect(json.error).toBe(MESSAGES.nothingToCommit);
    expect(gh.rest.git.createRef).not.toHaveBeenCalled();
  });
});

describe("POST /api/fix/pr: one PR per commit", () => {
  it.each([
    ["open", { state: "open", merged_at: null }],
    ["closed", { state: "closed", merged_at: null }],
    ["merged", { state: "closed", merged_at: "2026-01-02T00:00:00Z" }],
  ])("returns the existing %s PR without creating a new one", async (expected, pr) => {
    gh.rest.pulls.list.mockResolvedValue({ data: [{ number: 3, html_url: "https://github.com/o/r/pull/3", ...pr }] });

    const { status, json } = await callRoute(VALID);
    expect(status).toBe(200);
    expect(json).toEqual({ status: "exists", number: 3, url: "https://github.com/o/r/pull/3", state: expected });
    expect(gh.rest.pulls.list).toHaveBeenCalledWith(expect.objectContaining({ head: `o:${BRANCH}`, state: "all" }));
    expect(gh.rest.git.createRef).not.toHaveBeenCalled();
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(gh.rest.pulls.create).not.toHaveBeenCalled();
  });

  it("409: our branch exists without a PR, and is never overwritten", async () => {
    gh.rest.git.getRef.mockResolvedValue({ data: {} });
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(409);
    expect(json.error).toBe(MESSAGES.branchExists(BRANCH));
    expect(gh.rest.git.createRef).not.toHaveBeenCalled();
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(gh.rest.git.deleteRef).not.toHaveBeenCalled();
  });

  it("409: the branch appeared a moment ago (createRef says it already exists)", async () => {
    gh.rest.git.createRef.mockRejectedValue(githubError(422, "Reference already exists"));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(409);
    expect(json.error).toBe(MESSAGES.branchExists(BRANCH));
    expect(gh.rest.git.deleteRef).not.toHaveBeenCalled();
  });
});

describe("POST /api/fix/pr: GitHub problems", () => {
  it("409: the branch moved (expectedHeadOid didn't match), and our empty branch is removed", async () => {
    const moved = Object.assign(new Error("Request failed"), {
      name: "GraphqlResponseError",
      errors: [{ message: `Expected branch to point to "${SHA}" but it did not. Pull and try again.` }],
    });
    gh.graphql.mockRejectedValue(moved);

    const { status, json } = await callRoute(VALID);
    expect(status).toBe(409);
    expect(json.error).toBe(MESSAGES.branchMoved);
    expect(gh.rest.git.deleteRef).toHaveBeenCalledWith({ owner: "o", repo: "r", ref: `heads/${BRANCH}` });
    expect(gh.rest.pulls.create).not.toHaveBeenCalled();
  });

  it("409: a branch protection rule or ruleset blocks the branch", async () => {
    gh.rest.git.createRef.mockRejectedValue(githubError(422, "Repository rule violations found"));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(409);
    expect(json.error).toBe(MESSAGES.branchProtected);
  });

  it("429: GitHub's rate limit", async () => {
    gh.rest.pulls.list.mockRejectedValue(githubError(403, "API rate limit exceeded", { "x-ratelimit-remaining": "0" }));
    const { status } = await callRoute(VALID);
    expect(status).toBe(429);
  });

  it("502: any other GitHub error", async () => {
    gh.rest.pulls.list.mockRejectedValue(githubError(500, "Server Error"));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(502);
    expect(json.error).toBe(MESSAGES.github);
  });

  it("502: the PR couldn't be opened, and the branch with the commit is kept", async () => {
    gh.rest.pulls.create.mockRejectedValue(githubError(500, "Server Error"));
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(502);
    expect(json.error).toBe(MESSAGES.prFailed);
    expect(gh.rest.git.deleteRef).not.toHaveBeenCalled();
  });
});

describe("POST /api/fix/pr: success", () => {
  it("creates the branch at the scanned commit, commits the fixes and opens the PR", async () => {
    const { status, json } = await callRoute(VALID);
    expect(status).toBe(201);
    expect(json.status).toBe("created");
    expect(json.number).toBe(7);
    expect(json.url).toBe("https://github.com/o/r/pull/7");

    // The installation id came from GitHub, not from the request.
    expect(getInstallationOctokit).toHaveBeenCalledWith(42);

    // 1. The branch starts at the scanned commit.
    expect(gh.rest.git.createRef).toHaveBeenCalledWith({ owner: "o", repo: "r", ref: `refs/heads/${BRANCH}`, sha: SHA });

    // 2. The commit only happens if the branch still points at that commit.
    const input = gh.graphql.mock.calls[0][1].input;
    expect(input.expectedHeadOid).toBe(SHA);
    expect(input.branch).toEqual({ repositoryNameWithOwner: "o/r", branchName: BRANCH });
    const additions = input.fileChanges.additions as { path: string; contents: string }[];
    expect(additions.map((file) => file.path)).toEqual(["app.js"]); // not the executable file
    const newCode = Buffer.from(additions[0].contents, "base64").toString("utf8");
    expect(newCode).toContain('app.delete("/x", h);');
    expect(newCode).toContain('req.param("id")'); // not a safe rule: left as it was

    // 3. The PR goes into the default branch.
    const pr = gh.rest.pulls.create.mock.calls[0][0];
    expect(pr.head).toBe(BRANCH);
    expect(pr.base).toBe("trunk");
    expect(pr.title).toMatch(/^Fix \d+ Express 5 breaking changes? \(UpgradeLens\)$/);
    expect(input.message.headline).toBe(pr.title);

    // The executable file is reported back to the browser with its reason.
    expect(json.leftOutFiles).toEqual([{ path: "bin/cli.js", reason: expect.stringContaining("This file is executable") }]);
  });

  it("writes every section of the PR body", async () => {
    await callRoute(VALID);
    const { title, body } = gh.rest.pulls.create.mock.calls[0][0];

    // Only the fixes really in the commit are counted (app.js), not the left-out file.
    const fixedCount = (body.split("## ⚠️")[0].match(/^- \[/gm) ?? []).length;
    expect(fixedCount).toBeGreaterThan(0);
    expect(title).toBe(buildPrTitle(fixedCount));

    expect(body).toContain("UpgradeLens checked this repo");
    expect(body).toContain(`## ✅ Fixed automatically (${fixedCount})`);
    expect(body).toContain(`[\`app.js:1\`](https://github.com/o/r/blob/${SHA}/app.js#L1)`);
    expect(body).toContain('  - app.del("/x", h);');
    expect(body).toContain('  + app.delete("/x", h);');

    expect(body).toContain("## ⚠️ Needs your review");
    // The generic "never auto-fixed" reason is said once under the heading, not on every line.
    expect(body).toMatch(/app\.js:3`\]\([^)]+\) · \*\*R3\*\* `req\.param\(name\)`$/m);
    expect(body).toContain("Most use rules that are never fixed automatically, because the right fix depends on your code.");
    expect(body).not.toContain(REVIEW_REASONS.ruleNeverAutoFixed);
    expect(body).toMatch(/bin\/cli\.js:1`\]\([^)]+\) · \*\*R1\*\* .* · This file is executable/);

    expect(body).toContain(`Based on commit ${SHA}`);
    expect(body).toContain("https://upgradelens.vercel.app/report/0123456789abcdef01234567");
  });
});
