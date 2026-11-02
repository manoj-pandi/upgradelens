import { describe, expect, it } from "vitest";
import { Report } from "@/lib/models/Report";
import { getReport } from "@/lib/reports";
import { sampleResult } from "./fixtures/sampleResult";

describe("Report schema", () => {
  it("accepts a complete scan result", async () => {
    await expect(new Report(sampleResult()).validate()).resolves.toBeUndefined();
  });

  it("accepts '' as the folder (= whole repo)", async () => {
    const doc = new Report(sampleResult({ folder: "" }));
    await expect(doc.validate()).resolves.toBeUndefined();
    expect(doc.folder).toBe("");
  });

  it("rejects a finding with an unknown confidence", async () => {
    const doc = new Report(sampleResult());
    doc.set("files.0.findings.0.confidence", "low");

    await expect(doc.validate()).rejects.toThrow("confidence");
  });

  it("accepts a finding with no automatic fix (fix: null) and a note", async () => {
    const doc = new Report(sampleResult());
    doc.set("files.0.findings.0.fix", null);
    doc.set("files.0.findings.0.note", "Use an array of paths instead.");

    await expect(doc.validate()).resolves.toBeUndefined();
  });

  it("rejects a report without a commit sha", async () => {
    const doc = new Report(sampleResult());
    doc.set("sha", undefined);

    await expect(doc.validate()).rejects.toThrow("sha");
  });

  it("has a unique index on owner + repo + sha + folder (the cache key)", () => {
    const indexes = Report.schema.indexes();
    expect(indexes).toContainEqual([{ owner: 1, repo: 1, sha: 1, folder: 1 }, expect.objectContaining({ unique: true })]);
  });
});

describe("getReport", () => {
  it("returns null for a malformed id without touching the database", async () => {
    expect(await getReport("hello")).toBeNull();
    expect(await getReport("../../etc")).toBeNull();
  });
});
