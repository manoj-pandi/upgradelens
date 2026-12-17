import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";

vi.mock("@/lib/reports", () => ({ findReport: vi.fn() }));
vi.mock("@/lib/scanLimit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scanLimit")>()),
  checkRateLimit: vi.fn(),
}));
// Mocked GitHub: tests never call the real API.
vi.mock("@/lib/github", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/github")>()),
  fetchFileAtCommit: vi.fn(),
}));

// A tiny in-memory stand-in for the FixesCache collection, so the real cache code runs.
const cacheStore = vi.hoisted(() => new Map<string, unknown>());
const engine = vi.hoisted(() => ({ version: 1 }));
vi.mock("@/lib/db", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/fixes/version", () => ({
  get FIX_ENGINE_VERSION() {
    return engine.version;
  },
}));
vi.mock("@/lib/models/FixesCache", () => {
  const keyOf = (filter: Record<string, unknown>) => JSON.stringify(filter);
  return {
    FixesCache: {
      init: async () => undefined,
      findOne: (filter: Record<string, unknown>) => ({
        lean: async () => {
          const response = cacheStore.get(keyOf(filter));
          return response ? { response } : null;
        },
      }),
      updateOne: async (filter: Record<string, unknown>, update: { $setOnInsert: { response: unknown } }) => {
        if (!cacheStore.has(keyOf(filter))) cacheStore.set(keyOf(filter), update.$setOnInsert.response);
      },
    },
  };
});

import { POST } from "@/app/api/fixes/route";
import { FILE_UNAVAILABLE } from "@/lib/fixes/computeFixes";
import { REVIEW_REASONS } from "@/lib/fixes/safeRules";
import type { FixesResponse } from "@/lib/fixes/types";
import { fetchFileAtCommit } from "@/lib/github";
import { findReport, type SavedReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { checkRateLimit } from "@/lib/scanLimit";
import { scanFile } from "@/lib/scanner";

const SHA = "0123456789abcdef0123456789abcdef01234567";

// Real code, scanned by the real scanner, so the findings have real positions.
const FILES: Record<string, string> = {
  "app.js": `app.del("/x", h);\napp.get("/y", (req, res) => {\n  const id = req.param("id");\n  res.send(404);\n});\n`,
  "routes/back.js": `app.get("/b", (req, res) => res.redirect("back"));\n`,
  "gone.js": `app.del("/z", h);\n`,
};

const makeReport = (): SavedReport => {
  const files = Object.keys(FILES).map((path) => ({ path, findings: scanFile(FILES[path], path) }));
  const total = files.reduce((sum, file) => sum + file.findings.length, 0);
  return {
    id: "r1", owner: "o", repo: "r", branch: "main", sha: SHA, folder: "", files, skipped: [],
    summary: { totalFindings: total, byKind: { removed: total, behavior: 0 }, byRule: {}, filesScanned: 3, filesWithFindings: 3, filesSkipped: 0 },
    truncated: false, durationMs: 1, createdAt: "2026-01-01T00:00:00.000Z",
  };
};

const callRoute = async (body: unknown) => {
  const bodyText = typeof body === "string" ? body : JSON.stringify(body);
  const request = new Request("http://localhost/api/fixes", { method: "POST", headers: { "Content-Type": "application/json" }, body: bodyText });
  const response = await POST(request);
  return { status: response.status, json: await response.json() };
};

const VALID = { owner: "o", repo: "r", commitSha: SHA };

const fakeGitHub = () => {
  vi.mocked(fetchFileAtCommit).mockImplementation(async (_owner, _repo, _sha, path) => {
    if (path === "gone.js") throw new Error("not found");
    return FILES[path];
  });
};

afterEach(() => {
  vi.resetAllMocks();
  cacheStore.clear();
  engine.version = 1;
});

describe("POST /api/fixes", () => {
  it("400: body isn't JSON", async () => {
    const { status } = await callRoute("not json");
    expect(status).toBe(400);
  });

  it("400: invalid commit SHA or owner", async () => {
    expect((await callRoute({ ...VALID, commitSha: "abc" })).status).toBe(400);
    expect((await callRoute({ ...VALID, owner: "a/b" })).status).toBe(400);
    expect(findReport).not.toHaveBeenCalled();
  });

  it("429: the visitor hit the hourly limit", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    vi.mocked(checkRateLimit).mockRejectedValue(new ScanError("Too many", 429));

    const { status, json } = await callRoute(VALID);
    expect(status).toBe(429);
    expect(json.error).toBe("Too many");
    expect(fetchFileAtCommit).not.toHaveBeenCalled();
  });

  it("404: the commit was never scanned", async () => {
    vi.mocked(findReport).mockResolvedValue(null);

    const { status, json } = await callRoute({ ...VALID, folder: "src" });
    expect(status).toBe(404);
    expect(json.error).toContain("Scan the repo first");
    // The folder is normalized the same way as at scan time.
    expect(findReport).toHaveBeenCalledWith({ owner: "o", repo: "r", sha: SHA, folder: "src/" });
  });

  it("429: GitHub's rate limit while downloading files", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    vi.mocked(fetchFileAtCommit).mockRejectedValue(
      new RequestError("rate limit", 403, {
        request: { method: "GET", url: "https://api.github.com/x", headers: {} },
        response: { status: 403, url: "https://api.github.com/x", headers: { "x-ratelimit-remaining": "0" }, data: {} },
      }),
    );

    const { status } = await callRoute(VALID);
    expect(status).toBe(429);
  });

  it("200: fixes, per-finding diffs, review reasons and one combined patch", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    fakeGitHub();

    const { status, json } = await callRoute(VALID);
    const data = json as FixesResponse;

    expect(status).toBe(200);
    // Always read at the scanned commit, and never files without a safe finding.
    expect(vi.mocked(fetchFileAtCommit).mock.calls.map((call) => [call[2], call[3]]).sort()).toEqual([
      [SHA, "app.js"],
      [SHA, "gone.js"],
    ]);

    expect(data.summary).toEqual({ autoFixable: 2, needsReview: 3 });

    const app = data.files.find((file) => file.path === "app.js")!;
    expect(app.appliedCount).toBe(2);
    expect(app.applied.map((fix) => fix.fixedCode)).toEqual([`app.delete("/x", h);`, `res.sendStatus(404);`]);
    expect(app.applied[1].diff).toContain(`-  res.send(404);`);
    expect(app.applied[1].diff).not.toContain(`-app.del`); // a per-finding diff shows only its own change
    expect(app.skipped).toEqual([{ key: "app.js:3:13:R3", reason: REVIEW_REASONS.ruleNeverAutoFixed }]);

    const back = data.files.find((file) => file.path === "routes/back.js")!;
    expect(back.diff).toBe("");
    expect(back.skipped[0].reason).toBe(REVIEW_REASONS.ruleNeverAutoFixed);

    const gone = data.files.find((file) => file.path === "gone.js")!;
    expect(gone.skipped[0].reason).toBe(FILE_UNAVAILABLE);

    expect(data.patch).toContain("--- a/app.js\n+++ b/app.js");
    expect(data.patch).not.toContain("gone.js");
    // The browser never receives whole file contents.
    expect(JSON.stringify(data)).not.toContain("oldContent");
  });
});

describe("POST /api/fixes cache", () => {
  const allFilesAvailable = () => {
    vi.mocked(fetchFileAtCommit).mockImplementation(async (_owner, _repo, _sha, path) => FILES[path]);
  };

  it("the second call for the same report doesn't call GitHub or count against the limit", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    allFilesAvailable();

    const first = await callRoute(VALID);
    const callsAfterFirst = vi.mocked(fetchFileAtCommit).mock.calls.length;
    const second = await callRoute(VALID);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.json).toEqual(first.json);
    expect(callsAfterFirst).toBeGreaterThan(0);
    expect(fetchFileAtCommit).toHaveBeenCalledTimes(callsAfterFirst);
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
  });

  it("a new FIX_ENGINE_VERSION computes the fixes again", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    allFilesAvailable();

    await callRoute(VALID);
    const callsAfterFirst = vi.mocked(fetchFileAtCommit).mock.calls.length;
    engine.version = 2;
    await callRoute(VALID);

    expect(fetchFileAtCommit).toHaveBeenCalledTimes(callsAfterFirst * 2);
    expect(checkRateLimit).toHaveBeenCalledTimes(2);
  });

  it("doesn't cache a result where a file couldn't be downloaded", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    fakeGitHub(); // gone.js fails

    await callRoute(VALID);
    await callRoute(VALID);

    expect(cacheStore.size).toBe(0);
    expect(checkRateLimit).toHaveBeenCalledTimes(2);
  });

  it("caches only the browser response, never file contents", async () => {
    vi.mocked(findReport).mockResolvedValue(makeReport());
    allFilesAvailable();

    await callRoute(VALID);

    const saved = JSON.stringify([...cacheStore.values()]);
    expect(cacheStore.size).toBe(1);
    expect(saved).not.toContain("oldContent");
    expect(saved).not.toContain("newContent");
  });
});
