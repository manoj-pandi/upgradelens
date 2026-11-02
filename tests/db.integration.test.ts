import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Report } from "@/lib/models/Report";
import { findReportId, getReport, saveReport } from "@/lib/reports";
import { sampleResult } from "./fixtures/sampleResult";

const TEST_OWNER = "__upgradelens_test__";

describe.skipIf(!process.env.MONGODB_URI)("MongoDB (real database)", () => {
  beforeAll(async () => {
    await connectDB();
    await Report.deleteMany({ owner: TEST_OWNER });
  });

  afterAll(async () => {
    await Report.deleteMany({ owner: TEST_OWNER });
    await mongoose.disconnect();
  });

  it("saves a report, finds it by its key, and reads it back as plain data", async () => {
    const id = await saveReport(sampleResult({ owner: TEST_OWNER, sha: "a1" }));

    expect(await findReportId({ owner: TEST_OWNER, repo: "r", sha: "a1", folder: "" })).toBe(id);

    const report = await getReport(id);
    expect(report).toMatchObject({ id, owner: TEST_OWNER, sha: "a1", folder: "", summary: { byRule: { R1: 1 } } });
    expect(typeof report?.createdAt).toBe("string");
  });

  it("returns the existing report instead of saving a duplicate", async () => {
    const first = await saveReport(sampleResult({ owner: TEST_OWNER, sha: "b2" }));
    const second = await saveReport(sampleResult({ owner: TEST_OWNER, sha: "b2" }));

    expect(second).toBe(first);
    expect(await Report.countDocuments({ owner: TEST_OWNER, sha: "b2" })).toBe(1);
  });

  it("treats upper/lower case in owner and repo as the same repo", async () => {
    const id = await saveReport(sampleResult({ owner: TEST_OWNER, repo: "MyRepo", sha: "c3" }));
    expect(await findReportId({ owner: TEST_OWNER, repo: "myrepo", sha: "c3", folder: "" })).toBe(id);
  });

  it("returns null for a well-formed id that doesn't exist", async () => {
    expect(await getReport("000000000000000000000000")).toBeNull();
  });
});
