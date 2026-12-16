import { describe, expect, it, vi } from "vitest";
import type * as t from "@babel/types";

// Replace the real fixes: R1 inserts broken code, R7 does a normal rename.
// This proves the "re-parse after fixing" safety net throws away ALL fixes in that file.
vi.mock("@/lib/fixes/rules", () => ({
  RULE_FIXES: {
    R1: {
      matches: () => true,
      getEdits: () => [{ start: 0, end: 0, text: "(((" }],
    },
    R7: {
      matches: () => true,
      getEdits: (call: t.CallExpression) => {
        const property = (call.callee as t.MemberExpression).property;
        return [{ start: property.start, end: property.end, text: "sendStatus" }];
      },
    },
  },
}));

import { applyFixes, SKIP_REASONS } from "@/lib/fixes/applyFixes";
import { scanFile } from "@/lib/scanner";

describe("safety net", () => {
  it("if the fixed file doesn't parse, keeps the original and skips every fix in it", () => {
    const code = `app.del("/x", (req, res) => res.send(404));\n`;
    const result = applyFixes(code, scanFile(code, "app.js"));

    expect(result.newContent).toBe(code);
    expect(result.applied).toEqual([]);
    expect(result.skipped.map((s) => s.finding.ruleId)).toEqual(["R1", "R7"]);
    expect(result.skipped.every((s) => s.reason === SKIP_REASONS.resultDidNotParse)).toBe(true);
  });
});
