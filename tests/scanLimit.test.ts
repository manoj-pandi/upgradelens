import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectDB: vi.fn() }));

import { ScanAttempt } from "@/lib/models/ScanAttempt";
import { ScanError } from "@/lib/scanError";
import { SCAN_LIMIT, checkScanLimit, getClientIp } from "@/lib/scanLimit";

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
