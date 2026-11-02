import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanFile } from "@/lib/scanner";
import { RULES } from "@/lib/ruleMeta";

const scanExampleFile = (path: string): string[] => {
  const fileUrl = new URL(`../examples/express4-shop/${path}`, import.meta.url);
  const code = readFileSync(fileUrl, "utf8");
  const findings = scanFile(code, path);
  return findings.map((finding) => finding.ruleId);
};

describe("example app", () => {
  it("finds the expected problems in each file", () => {
    expect(scanExampleFile("server.js")).toEqual(["C3", "R1", "R7", "C1", "R6"]);
    expect(scanExampleFile("routes/products.js")).toEqual(["C2", "R2", "R5", "C1", "R3", "R4", "R8"]);
    expect(scanExampleFile("routes/files.js")).toEqual(["C1", "R10", "C1", "R9"]);
    expect(scanExampleFile("lib/cache.js")).toEqual([]);
  });

  it("shows every rule at least once", () => {
    const found = [
      ...scanExampleFile("server.js"),
      ...scanExampleFile("routes/products.js"),
      ...scanExampleFile("routes/files.js"),
    ];
    for (const rule of RULES) {
      expect(found).toContain(rule.id);
    }
  });
});
