import { describe, expect, it } from "vitest";
import { buildPrContent, buildPrTitle } from "@/lib/fixes/prContent";
import { getFindingKey, type FixesResponse } from "@/lib/fixes/types";
import type { SavedReport } from "@/lib/reports";
import type { Finding } from "@/lib/scanner";

const SHA = "0123456789abcdef0123456789abcdef01234567";

const finding = (line: number, code: string): Finding => ({
  ruleId: "R1", file: "app.js", line, column: 0, code, fix: null, message: "m", confidence: "high",
});

const makeInput = (findings: Finding[], fixedCode: (item: Finding) => string) => {
  const report: SavedReport = {
    id: "r1", owner: "o", repo: "r", branch: "main", sha: SHA, folder: "",
    files: [{ path: "app.js", findings }], skipped: [],
    summary: { totalFindings: findings.length, byKind: { removed: findings.length, behavior: 0 }, byRule: {}, filesScanned: 1, filesWithFindings: 1, filesSkipped: 0 },
    truncated: false, durationMs: 1, createdAt: "2026-01-01T00:00:00.000Z",
  };
  const fixes: FixesResponse = {
    files: [{
      path: "app.js", diff: "x", appliedCount: findings.length, skipped: [],
      applied: findings.map((item) => ({ key: getFindingKey(item), diff: "", fixedCode: fixedCode(item) })),
    }],
    patch: "",
    summary: { autoFixable: findings.length, needsReview: 0 },
  };
  return { report, fixes, committedPaths: new Set(["app.js"]), leftOutFiles: [] };
};

describe("buildPrTitle", () => {
  it("uses the singular for one change", () => {
    expect(buildPrTitle(1)).toBe("Fix 1 Express 5 breaking change (UpgradeLens)");
    expect(buildPrTitle(4)).toBe("Fix 4 Express 5 breaking changes (UpgradeLens)");
  });
});

describe("buildPrContent", () => {
  it("uses a longer code fence when the code itself contains ```", () => {
    const item = finding(1, "app.del(`a```b`, h);");
    const { body } = buildPrContent(makeInput([item], () => "app.delete(`a```b`, h);"));
    expect(body).toContain("  ````diff");
  });

  it("stays under GitHub's 65,536 character limit and says how many were left out", () => {
    const many = Array.from({ length: 2000 }, (_, index) => finding(index + 1, `app.del("/${"x".repeat(60)}", h);`));
    const { body, fixedCount } = buildPrContent(makeInput(many, (item) => item.code.replace("del", "delete")));
    expect(body.length).toBeLessThan(65536);
    expect(body).toMatch(/- …and \d+ more\. See the full report\./);
    expect(body).toContain("Full report: https://upgradelens.vercel.app/report/r1");
    expect(fixedCount).toBe(2000); // the title still counts every committed fix
  });
});
