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

afterEach(() => {
  vi.resetAllMocks();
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
    vi.mocked(checkRateLimit).mockRejectedValue(new ScanError("Too many", 429));

    const { status, json } = await callRoute(VALID);
    expect(status).toBe(429);
    expect(json.error).toBe("Too many");
    expect(findReport).not.toHaveBeenCalled();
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
    vi.mocked(fetchFileAtCommit).mockImplementation(async (_owner, _repo, _sha, path) => {
      if (path === "gone.js") throw new Error("not found");
      return FILES[path];
    });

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
