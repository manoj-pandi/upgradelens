// Tests for app/api/scan/route.ts. We call the POST function directly with a fake Request,
// and replace ("mock") GitHub scanning and the database, so these tests need neither.
import { afterEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

// vi.mock replaces a whole module with fakes, for every file that imports it (including route.ts).
// vi.fn() is an empty fake function; each test decides what it returns.
// Note: Vitest moves vi.mock calls to the top of the file automatically, so they apply before the imports below.
vi.mock("@/lib/scanRepo", () => ({ resolveRepo: vi.fn(), scanRepo: vi.fn() }));
vi.mock("@/lib/reports", () => ({ findReportId: vi.fn(), saveReport: vi.fn() }));

import { POST } from "@/app/api/scan/route";
import { findReportId, saveReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { resolveRepo, scanRepo } from "@/lib/scanRepo";
import { sampleResult } from "./fixtures/sampleResult";

const TARGET = { owner: "o", repo: "r", branch: "main", sha: "abc" };

// Calls the route with this body and returns the status code and the parsed JSON answer.
// A string body is sent as-is (used for the "not JSON" test); anything else is turned into JSON.
const callRoute = async (body: unknown) => {
  let bodyText: string;
  if (typeof body === "string") {
    bodyText = body;
  } else {
    bodyText = JSON.stringify(body);
  }

  const request = new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: bodyText,
  });
  const response = await POST(request);
  const json = await response.json();
  return { status: response.status, json: json };
};

// Clear what each fake returned and how it was called, so tests don't affect each other.
afterEach(() => {
  vi.resetAllMocks();
});

// Some tests trigger console.error on purpose. This keeps the test output clean.
const hideErrorLogs = () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
};

describe("POST /api/scan", () => {
  it("rejects a body that isn't JSON", async () => {
    const { status, json } = await callRoute("not json");

    expect(status).toBe(400);
    expect(json.error).toContain("JSON");
  });

  it("rejects a bad URL with the same message the form shows", async () => {
    const { status, json } = await callRoute({ url: "https://gitlab.com/a/b" });

    expect(status).toBe(400);
    expect(json.error).toBe("Use a repo URL like https://github.com/owner/repo");
    expect(resolveRepo).not.toHaveBeenCalled(); // never talks to GitHub for bad input
  });

  it("returns the saved report without scanning again (cache hit)", async () => {
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    vi.mocked(findReportId).mockResolvedValue("saved-id");

    const { status, json } = await callRoute({ url: "https://github.com/o/r", folder: "src" });

    expect(status).toBe(200);
    expect(json).toEqual({ id: "saved-id", cached: true });
    // The folder was cleaned by the schema ("src" → "src/") before looking it up
    expect(findReportId).toHaveBeenCalledWith({ owner: "o", repo: "r", sha: "abc", folder: "src/" });
    expect(scanRepo).not.toHaveBeenCalled();
  });

  it("scans, saves, and returns the new id when there's no saved report", async () => {
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    vi.mocked(findReportId).mockResolvedValue(null);
    vi.mocked(scanRepo).mockResolvedValue(sampleResult());
    vi.mocked(saveReport).mockResolvedValue("new-id");

    const { status, json } = await callRoute({ url: "https://github.com/o/r" });

    expect(status).toBe(201);
    expect(json).toEqual({ id: "new-id", cached: false });
    expect(findReportId).toHaveBeenCalledWith({ owner: "o", repo: "r", sha: "abc", folder: "" }); // "" = whole repo
    expect(scanRepo).toHaveBeenCalledWith(TARGET, undefined);
  });

  it("passes a ScanError's message and status straight to the user", async () => {
    vi.mocked(resolveRepo).mockRejectedValue(new ScanError("Repo not found, or it's private.", 404));

    const { status, json } = await callRoute({ url: "https://github.com/o/missing" });

    expect(status).toBe(404);
    expect(json.error).toBe("Repo not found, or it's private.");
  });

  it("answers 503 when the database can't be reached", async () => {
    hideErrorLogs();
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    const databaseError = new mongoose.Error.MongooseServerSelectionError("connect ECONNREFUSED");
    vi.mocked(findReportId).mockRejectedValue(databaseError);

    const { status } = await callRoute({ url: "https://github.com/o/r" });

    expect(status).toBe(503);
  });

  it("hides the details of unexpected errors from the user", async () => {
    hideErrorLogs();
    vi.mocked(resolveRepo).mockRejectedValue(new Error("secret internal detail mongodb://user:pass@host"));

    const { status, json } = await callRoute({ url: "https://github.com/o/r" });

    expect(status).toBe(500);
    expect(json.error).toBe("Something went wrong on our side. Please try again.");
    expect(JSON.stringify(json)).not.toContain("secret");
  });
});
