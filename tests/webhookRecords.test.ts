import { afterEach, describe, expect, it, vi } from "vitest";
import { mongo } from "mongoose";

vi.mock("@/lib/db", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/models/WebhookDelivery", () => ({ WebhookDelivery: { init: vi.fn(), create: vi.fn() } }));
vi.mock("@/lib/models/WebhookRun", () => ({
  WebhookRun: { init: vi.fn(), create: vi.fn(), exists: vi.fn(), countDocuments: vi.fn(), updateOne: vi.fn(), findOne: vi.fn() },
}));

import { WebhookDelivery } from "@/lib/models/WebhookDelivery";
import { WebhookRun } from "@/lib/models/WebhookRun";
import { claimDelivery, claimRun, countRecentRuns, hasNewerRun, isOurCommit, markOurCommit } from "@/lib/webhook/records";

const duplicateKey = () => new mongo.MongoServerError({ message: "E11000 duplicate key", code: 11000 });
const KEY = { installationId: 9, owner: "O", repo: "R", prNumber: 3, headSha: "a".repeat(40) };

afterEach(() => {
  vi.resetAllMocks();
});

describe("webhook records: insert first, a duplicate means stop", () => {
  it("claimDelivery: true for a new delivery, false for a redelivery", async () => {
    vi.mocked(WebhookDelivery.create).mockResolvedValueOnce({} as never).mockRejectedValueOnce(duplicateKey());
    expect(await claimDelivery("d1")).toBe(true);
    expect(await claimDelivery("d1")).toBe(false);
  });

  it("claimRun: true once per repo + PR + head sha (stored lowercase)", async () => {
    vi.mocked(WebhookRun.create).mockResolvedValueOnce({} as never).mockRejectedValueOnce(duplicateKey());
    expect(await claimRun(KEY)).toBe(true);
    expect(WebhookRun.create).toHaveBeenCalledWith({ ...KEY, owner: "o", repo: "r" });
    expect(await claimRun(KEY)).toBe(false);
  });

  it("other database errors are passed on", async () => {
    vi.mocked(WebhookDelivery.create).mockRejectedValue(new Error("down"));
    await expect(claimDelivery("d2")).rejects.toThrow("down");
  });

  it("isOurCommit looks for commits we created", async () => {
    vi.mocked(WebhookRun.exists).mockResolvedValueOnce({ _id: "x" } as never).mockResolvedValueOnce(null);
    expect(await isOurCommit("f".repeat(40))).toBe(true);
    expect(WebhookRun.exists).toHaveBeenCalledWith({ createdSha: "f".repeat(40) });
    expect(await isOurCommit("e".repeat(40))).toBe(false);
  });

  it("countRecentRuns counts this installation's runs in the last hour", async () => {
    vi.mocked(WebhookRun.countDocuments).mockResolvedValue(4);
    expect(await countRecentRuns(9)).toBe(4);
    const filter = vi.mocked(WebhookRun.countDocuments).mock.calls[0][0] as unknown as { installationId: number; createdAt: { $gte: Date } };
    expect(filter.installationId).toBe(9);
    const age = Date.now() - filter.createdAt.$gte.getTime();
    expect(age).toBeGreaterThanOrEqual(60 * 60 * 1000 - 50);
    expect(age).toBeLessThan(60 * 60 * 1000 + 1000);
  });
});

describe("webhook records: our own commits (B2)", () => {
  const RUN = { owner: "O", repo: "R", prNumber: 3, headSha: "a".repeat(40) };

  it("markOurCommit saves the sha we pushed on this run's record", async () => {
    await markOurCommit(RUN, "C".repeat(40));
    expect(WebhookRun.updateOne).toHaveBeenCalledWith(
      { owner: "o", repo: "r", prNumber: 3, headSha: "a".repeat(40) },
      { $set: { createdSha: "c".repeat(40) } },
    );
  });

  // findOne(...).sort(...).select(...).lean() resolves to the newest run of the PR.
  const newestRun = (headSha: string | null) => {
    const lean = vi.fn().mockResolvedValue(headSha === null ? null : { headSha });
    vi.mocked(WebhookRun.findOne).mockReturnValue({ sort: () => ({ select: () => ({ lean }) }) } as never);
  };

  it("hasNewerRun: false when the newest run is this commit (or there is none)", async () => {
    newestRun("a".repeat(40));
    expect(await hasNewerRun(RUN)).toBe(false);
    expect(WebhookRun.findOne).toHaveBeenCalledWith({ owner: "o", repo: "r", prNumber: 3 });
    newestRun(null);
    expect(await hasNewerRun(RUN)).toBe(false);
  });

  it("hasNewerRun: true when a newer commit of the PR has its own run", async () => {
    newestRun("b".repeat(40));
    expect(await hasNewerRun(RUN)).toBe(true);
  });
});
