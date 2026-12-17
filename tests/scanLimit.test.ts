import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectDB: vi.fn() }));

import { ScanAttempt } from "@/lib/models/ScanAttempt";
import { ScanError } from "@/lib/scanError";
import { FIXES_LIMIT, INSTALLED_CHECK_LIMIT, SCAN_LIMIT, checkRateLimit, checkScanLimit, getClientIp } from "@/lib/scanLimit";

const requestWith = (headers: Record<string, string>) => new Request("http://localhost/api/scan", { headers });

const fakeDatabase = (count: number) => {
  vi.spyOn(ScanAttempt, "init").mockResolvedValue(undefined as never);
  const countDocuments = vi.spyOn(ScanAttempt, "countDocuments").mockResolvedValue(count as never);
  const create = vi.spyOn(ScanAttempt, "create").mockResolvedValue({} as never);
  return { countDocuments, create };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getClientIp", () => {
  it("prefers x-real-ip", () => {
    expect(getClientIp(requestWith({ "x-real-ip": "198.51.100.1", "x-forwarded-for": "203.0.113.7" }))).toBe("198.51.100.1");
  });

  it("takes the first address in x-forwarded-for (the visitor, not the proxies)", () => {
    expect(getClientIp(requestWith({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("falls back to 'unknown' when there are no headers (local development)", () => {
    expect(getClientIp(requestWith({}))).toBe("unknown");
  });
});

describe("checkScanLimit", () => {
  it("records the scan when the visitor is under the limit", async () => {
    const { create } = fakeDatabase(SCAN_LIMIT - 1);

    await expect(checkScanLimit("203.0.113.7")).resolves.toBeUndefined();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("throws a 429 ScanError and records nothing when the visitor is at the limit", async () => {
    const { create } = fakeDatabase(SCAN_LIMIT);

    const error = await checkScanLimit("203.0.113.7").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ScanError);
    expect((error as ScanError).status).toBe(429);
    expect(create).not.toHaveBeenCalled();
  });

  it("stores a hash of the IP, never the IP itself", async () => {
    const { create } = fakeDatabase(0);

    await checkScanLimit("203.0.113.7");

    const saved = JSON.stringify(create.mock.calls[0][0]);
    expect(saved).not.toContain("203.0.113.7");
    expect(saved).toMatch(/[a-f0-9]{64}/);
  });

  it("only counts this visitor's scans from the last hour", async () => {
    const { countDocuments } = fakeDatabase(0);

    await checkScanLimit("203.0.113.7");

    const filter = countDocuments.mock.calls[0][0] as unknown as { createdAt: { $gte: Date } };
    const ageMs = Date.now() - filter.createdAt.$gte.getTime();
    expect(ageMs).toBeGreaterThanOrEqual(60 * 60 * 1000 - 1000);
    expect(ageMs).toBeLessThanOrEqual(60 * 60 * 1000 + 1000);
  });
});

describe("checkRateLimit (one limit per action)", () => {
  it("scans also count old records saved before `action` existed", async () => {
    const { countDocuments, create } = fakeDatabase(0);

    await checkRateLimit("203.0.113.7", "scan");

    const filter = countDocuments.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(filter.$or).toEqual([{ action: "scan" }, { action: { $exists: false } }]);
    expect(create.mock.calls[0][0]).toMatchObject({ action: "scan" });
  });

  it("fixes are counted separately, and allow 30 per hour", async () => {
    const { countDocuments, create } = fakeDatabase(FIXES_LIMIT - 1);

    await checkRateLimit("203.0.113.7", "fixes");

    const filter = countDocuments.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(filter.action).toBe("fixes");
    expect(filter.$or).toBeUndefined();
    expect(create.mock.calls[0][0]).toMatchObject({ action: "fixes" });
  });

  it("blocks fixes at 30 with a 429", async () => {
    fakeDatabase(FIXES_LIMIT);

    const error = await checkRateLimit("203.0.113.7", "fixes").catch((e: unknown) => e);
    expect((error as ScanError).status).toBe(429);
    expect((error as ScanError).message).toContain("auto-fixes");
  });

  it("pull requests allow 5 per hour", async () => {
    fakeDatabase(5);

    const error = await checkRateLimit("203.0.113.7", "pr").catch((e: unknown) => e);
    expect((error as ScanError).status).toBe(429);
  });
});

describe("installed-check limit", () => {
  it("allows 60 checks per hour", async () => {
    fakeDatabase(INSTALLED_CHECK_LIMIT - 1);
    await expect(checkRateLimit("203.0.113.7", "installed")).resolves.toBeUndefined();
  });

  it("blocks the 61st check with a 429", async () => {
    fakeDatabase(INSTALLED_CHECK_LIMIT);
    const error = await checkRateLimit("203.0.113.7", "installed").catch((e: unknown) => e);
    expect((error as ScanError).status).toBe(429);
  });
});
