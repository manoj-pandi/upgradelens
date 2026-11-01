// Checks the example app in examples/express4-shop/, which the "Try an example" button scans.
// If someone edits the example (or the scanner) by mistake, this test tells us before visitors notice.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanFile } from "@/lib/scanner";
import { RULES } from "@/lib/ruleMeta";

// Scans one file of the example and returns the rule IDs found, in line order.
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
    // Our own cache.del() is not Express's app.del()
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
