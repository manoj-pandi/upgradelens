import { describe, expect, it } from "vitest";
import { isExpressUpgrade, lowestMajor, readExpressRange } from "@/lib/webhook/detectUpgrade";

const pkg = (deps: Record<string, unknown>) => JSON.stringify(deps);

describe("readExpressRange", () => {
  it("reads express from dependencies, then devDependencies", () => {
    expect(readExpressRange(pkg({ dependencies: { express: "^4.18.2" } }))).toBe("^4.18.2");
    expect(readExpressRange(pkg({ devDependencies: { express: "5.1.0" } }))).toBe("5.1.0");
  });

  it("null when there is no package.json, no express, or broken JSON", () => {
    expect(readExpressRange(null)).toBeNull();
    expect(readExpressRange(pkg({ dependencies: { koa: "^2" } }))).toBeNull();
    expect(readExpressRange("{ not json")).toBeNull();
    expect(readExpressRange("[]")).toBeNull();
  });
});

describe("lowestMajor", () => {
  it.each([
    ["^4.18.2", 4],
    ["~4.17.1", 4],
    ["4.x", 4],
    [">=4 <6", 4],
    ["^5.0.0", 5],
    ["5", 5],
    [">=5.1.0", 5],
    ["^3.0.0 || ^4.0.0", 3],
  ])("%s → %d", (range, major) => {
    expect(lowestMajor(range)).toBe(major);
  });

  it.each(["*", "", "latest", "next", "x", "github:expressjs/express", "workspace:*", "npm:express@5", "file:../express"])(
    "unreadable: %j",
    (range) => {
      expect(lowestMajor(range)).toBeNull();
    },
  );
});

describe("isExpressUpgrade", () => {
  it("true only from <5 to >=5", () => {
    expect(isExpressUpgrade("^4.18.2", "^5.1.0")).toBe(true);
    expect(isExpressUpgrade("~3.0.0", "5.0.0")).toBe(true);
    expect(isExpressUpgrade("^4.18.2", "^4.21.0")).toBe(false); // 4 → 4
    expect(isExpressUpgrade("^5.0.0", "^5.1.0")).toBe(false); // already on 5
    expect(isExpressUpgrade("^5.0.0", "^4.0.0")).toBe(false); // a downgrade
  });

  it("false when either side can't be read, or express is missing", () => {
    expect(isExpressUpgrade("latest", "^5.0.0")).toBe(false);
    expect(isExpressUpgrade("^4.0.0", "*")).toBe(false);
    expect(isExpressUpgrade(null, "^5.0.0")).toBe(false); // express newly added
    expect(isExpressUpgrade("^4.0.0", null)).toBe(false); // express removed
  });
});
