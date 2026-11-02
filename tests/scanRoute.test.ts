import { afterEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

vi.mock("@/lib/scanRepo", () => ({ resolveRepo: vi.fn(), scanRepo: vi.fn() }));
vi.mock("@/lib/reports", () => ({ findReportId: vi.fn(), saveReport: vi.fn() }));
vi.mock("@/lib/scanLimit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scanLimit")>()),
  checkScanLimit: vi.fn(),
}));

import { POST } from "@/app/api/scan/route";
import { findReportId, saveReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { checkScanLimit } from "@/lib/scanLimit";
import { resolveRepo, scanRepo } from "@/lib/scanRepo";
import { sampleResult } from "./fixtures/sampleResult";

const TARGET = { owner: "o", repo: "r", branch: "main", sha: "abc" };

const callRoute = async (body: unknown, headers: Record<string, string> = {}) => {
  let bodyText: string;
  if (typeof body === "string") {
    bodyText = body;
  } else {
    bodyText = JSON.stringify(body);
  }

  const request = new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: bodyText,
  });
  const response = await POST(request);
  const json = await response.json();
  return { status: response.status, json: json };
};

afterEach(() => {
  vi.resetAllMocks();
});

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
    expect(resolveRepo).not.toHaveBeenCalled();
  });

  it("returns the saved report without scanning again (cache hit)", async () => {
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    vi.mocked(findReportId).mockResolvedValue("saved-id");

    const { status, json } = await callRoute({ url: "https://github.com/o/r", folder: "src" });

    expect(status).toBe(200);
    expect(json).toEqual({ id: "saved-id", cached: true });
    expect(findReportId).toHaveBeenCalledWith({ owner: "o", repo: "r", sha: "abc", folder: "src/" });
    expect(scanRepo).not.toHaveBeenCalled();
    expect(checkScanLimit).not.toHaveBeenCalled();
  });

  it("checks the visitor's scan limit before a new scan, using their IP", async () => {
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    vi.mocked(findReportId).mockResolvedValue(null);
    vi.mocked(scanRepo).mockResolvedValue(sampleResult());
    vi.mocked(saveReport).mockResolvedValue("new-id");

    await callRoute({ url: "https://github.com/o/r" }, { "x-forwarded-for": "203.0.113.7, 10.0.0.1" });

    expect(checkScanLimit).toHaveBeenCalledWith("203.0.113.7");
  });

  it("answers 429 and doesn't scan when the visitor is over the limit", async () => {
    vi.mocked(resolveRepo).mockResolvedValue(TARGET);
    vi.mocked(findReportId).mockResolvedValue(null);
    vi.mocked(checkScanLimit).mockRejectedValue(new ScanError("You've started 5 new scans in the last hour.", 429));

    const { status, json } = await callRoute({ url: "https://github.com/o/r" });

    expect(status).toBe(429);
    expect(json.error).toContain("5 new scans");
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
    expect(findReportId).toHaveBeenCalledWith({ owner: "o", repo: "r", sha: "abc", folder: "" });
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
