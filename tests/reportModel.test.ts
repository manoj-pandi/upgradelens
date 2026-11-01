// Tests for lib/models/Report.ts and lib/reports.ts that need NO database:
// Mongoose can check a document against the schema without connecting anywhere.
import { describe, expect, it } from "vitest";
import { Report } from "@/lib/models/Report";
import { getReport } from "@/lib/reports";
import { sampleResult } from "./fixtures/sampleResult";

describe("Report schema", () => {
  it("accepts a complete scan result", async () => {
    // validate() finishes quietly when everything is valid, and throws a ValidationError when not
    await expect(new Report(sampleResult()).validate()).resolves.toBeUndefined();
  });

  it("accepts '' as the folder (= whole repo)", async () => {
    const doc = new Report(sampleResult({ folder: "" }));
    await expect(doc.validate()).resolves.toBeUndefined();
    expect(doc.folder).toBe("");
  });

  it("rejects a finding with an unknown confidence", async () => {
    const doc = new Report(sampleResult());
    // doc.set() changes one field by its path: files → first file → findings → first finding → confidence
    doc.set("files.0.findings.0.confidence", "low");

    await expect(doc.validate()).rejects.toThrow("confidence");
  });

  it("rejects a report without a commit sha", async () => {
    const doc = new Report(sampleResult());
    doc.set("sha", undefined); // remove the sha

    await expect(doc.validate()).rejects.toThrow("sha");
  });

  it("has a unique index on owner + repo + sha + folder (the cache key)", () => {
    const indexes = Report.schema.indexes();
    expect(indexes).toContainEqual([{ owner: 1, repo: 1, sha: 1, folder: 1 }, expect.objectContaining({ unique: true })]);
  });
});

describe("getReport", () => {
  it("returns null for a malformed id without touching the database", async () => {
    // No MONGODB_URI is set in tests; if getReport tried to connect, this would throw instead.
    expect(await getReport("hello")).toBeNull();
    expect(await getReport("../../etc")).toBeNull();
  });
});
