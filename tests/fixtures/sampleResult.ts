// A small but complete scan result, like lib/scanRepo.ts would return. Shared by the database tests.
import type { ScanResult } from "@/lib/scanRepo";

export const sampleResult = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  owner: "o",
  repo: "r",
  branch: "main",
  sha: "commit1",
  folder: "",
  files: [
    {
      path: "app.js",
      findings: [
        {
          ruleId: "R1", file: "app.js", line: 1, column: 0, code: `app.del("/x", h);`,
          fix: "app.delete(...)", message: "app.del() was removed", confidence: "high",
        },
      ],
    },
  ],
  skipped: [{ path: "broken.js", reason: "parse-error" }],
  summary: {
    totalFindings: 1, byKind: { removed: 1, behavior: 0 }, byRule: { R1: 1 },
    filesScanned: 1, filesWithFindings: 1, filesSkipped: 1,
  },
  truncated: false,
  durationMs: 1234,
  ...overrides,
});
