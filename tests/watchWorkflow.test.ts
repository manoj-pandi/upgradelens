import { describe, expect, it } from "vitest";
import { draftFileSchema, REVIEW_NOTE, type DraftFile } from "@/scripts/watch/draftSchema";
import { buildPrBody, buildPrTitle, draftBranchName } from "@/scripts/watch/prBody";
import { pickTargets } from "@/scripts/watch/targets";
import { packageSlug, raiseLastSeen, type WatchedPackage } from "@/scripts/watch/watched";

const EXPRESS: WatchedPackage = { package: "express", githubRepo: "expressjs/express", lastSeen: "5.3.0" };
const TYPES: WatchedPackage = { package: "@types/node", githubRepo: "DefinitelyTyped/DefinitelyTyped", lastSeen: "24.0.0" };

const SOURCE = "https://github.com/expressjs/express/releases/tag/v6.0.0";

const makeDraft = (overrides: Partial<DraftFile> = {}): DraftFile =>
  draftFileSchema.parse({
    package: "express",
    fromVersion: "5.3.0",
    toVersion: "6.0.0",
    model: "gemini-helium",
    createdAt: "2026-12-21T00:00:00.000Z",
    note: REVIEW_NOTE,
    inputCut: false,
    sources: [{ url: SOURCE, title: "Release notes v6.0.0", chars: 1200, cut: false }],
    droppedRules: 0,
    rules: [
      {
        id: "D1", title: "a", kind: "renamed", realKind: "removed", oldApi: "app.x()", explanation: "e",
        confidence: "high", sourceUrl: SOURCE, suggestedAutoFix: false,
      },
      {
        id: "D2", title: "b", kind: "behavior-changed", realKind: "behavior", oldApi: "req.y", explanation: "e",
        confidence: "medium", sourceUrl: SOURCE, suggestedAutoFix: false,
      },
    ],
    ...overrides,
  });

describe("names", () => {
  it("branch and file names are safe for scoped packages", () => {
    expect(packageSlug("@types/express")).toBe("types-express");
    expect(draftBranchName("express", "6.0.0")).toBe("upgradelens-rules/express-6.0.0");
    expect(draftBranchName("@types/express", "6.0.0")).toBe("upgradelens-rules/types-express-6.0.0");
  });
});

describe("raiseLastSeen", () => {
  it("raises lastSeen to a newer version", () => {
    expect(raiseLastSeen([EXPRESS, TYPES], "express", "6.0.0").map((item) => item.lastSeen)).toEqual(["6.0.0", "24.0.0"]);
  });

  it("never lowers it: a manual run for 5.0.0 keeps 5.3.0", () => {
    expect(raiseLastSeen([EXPRESS], "express", "5.0.0")[0].lastSeen).toBe("5.3.0");
  });
});

describe("pickTargets", () => {
  it("--version: exactly one package", () => {
    expect(pickTargets([EXPRESS], null, undefined, "5.0.0")).toEqual([{ watched: EXPRESS, to: "5.0.0" }]);
    expect(() => pickTargets([EXPRESS, TYPES], null, undefined, "5.0.0")).toThrow("also needs --package");
    expect(() => pickTargets([EXPRESS], null, "koa", "5.0.0")).toThrow('"koa" isn\'t in watched.json');
  });

  it("without --version: the new versions from watch:check, for watched packages only", () => {
    const newVersions = [
      { package: "express", to: "6.0.0" },
      { package: "not-watched", to: "2.0.0" },
    ];
    expect(pickTargets([EXPRESS, TYPES], newVersions)).toEqual([{ watched: EXPRESS, to: "6.0.0" }]);
    expect(pickTargets([EXPRESS], [])).toEqual([]);
  });
});

describe("approval pull request", () => {
  it("title says it needs review", () => {
    expect(buildPrTitle(makeDraft())).toBe("Draft rules for express 6.0.0 (AI-drafted, needs review)");
  });

  it("body: the AI note, what changed, the sources and a checklist", () => {
    const body = buildPrBody(makeDraft(), "6.0.0");
    expect(body.startsWith(`> ⚠️ **${REVIEW_NOTE}**`)).toBe(true);
    expect(body).toContain("**express 6.0.0**, compared with 5.3.0");
    expect(body).toContain("Draft rules: **2** (1 renamed, 1 behavior-changed). Confidence: 1 high, 1 medium.");
    expect(body).toContain("lastSeen for express is now 6.0.0");
    expect(body).toContain(`- [Release notes v6.0.0](${SOURCE}): 1200 characters`);
    expect(body).toContain("## Reviewer checklist");
    expect(body).toContain("- [ ] Check every rule");
    expect(body).toContain("npm run watch:compare -- rules/drafts/express-6.0.0.json");
    expect(body).not.toContain("Dropped");
    expect(body).not.toContain("✂️");
  });

  it("body: says when rules were dropped, input was cut, or lastSeen didn't change", () => {
    const body = buildPrBody(makeDraft({ droppedRules: 3, inputCut: true }), "6.1.0");
    expect(body).toContain("Dropped: 3 rule(s)");
    expect(body).toContain("✂️ The sources were too long");
    expect(body).toContain("unchanged. lastSeen 6.1.0 is already newer");
  });
});
