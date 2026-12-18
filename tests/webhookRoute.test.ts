import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sign } from "@octokit/webhooks-methods";

// The database and the slow PR work are mocked. after() runs its callback right away,
// and we keep the promise so tests can wait for it.
const background = vi.hoisted(() => ({ tasks: [] as Promise<unknown>[] }));
vi.mock("next/server", () => ({
  after: (callback: () => Promise<unknown>) => {
    background.tasks.push(callback());
  },
}));
vi.mock("@/lib/webhook/records", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/webhook/records")>()),
  claimDelivery: vi.fn(),
  claimRun: vi.fn(),
  countRecentRuns: vi.fn(),
  isOurCommit: vi.fn(),
}));
vi.mock("@/lib/webhook/handlePullRequest", () => ({ handlePullRequest: vi.fn() }));

import { POST } from "@/app/api/github/webhook/route";
import { handlePullRequest } from "@/lib/webhook/handlePullRequest";
import { claimDelivery, claimRun, countRecentRuns, isOurCommit } from "@/lib/webhook/records";

const SECRET = "test-webhook-secret";
const HEAD = "a".repeat(40);

const makeEvent = (overrides: Record<string, unknown> = {}) => ({
  action: "synchronize",
  number: 12,
  pull_request: {
    head: { sha: HEAD, ref: "deps/express-5", repo: { full_name: "o/r" } },
    base: { sha: "b".repeat(40), ref: "main", repo: { full_name: "o/r" } },
  },
  repository: { name: "r", owner: { login: "o" }, private: false, default_branch: "main" },
  installation: { id: 99 },
  sender: { login: "dependabot[bot]" },
  ...overrides,
});

const send = async (payload: unknown, options: { event?: string; signature?: string | null; delivery?: string | null } = {}) => {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json", "x-github-event": options.event ?? "pull_request" };
  const signature = options.signature === undefined ? await sign(SECRET, body) : options.signature;
  if (signature !== null) headers["x-hub-signature-256"] = signature;
  const delivery = options.delivery === undefined ? "delivery-1" : options.delivery;
  if (delivery !== null) headers["x-github-delivery"] = delivery;

  const response = await POST(new Request("http://localhost/api/github/webhook", { method: "POST", headers, body }));
  await Promise.all(background.tasks);
  return { status: response.status, json: await response.json() };
};

beforeEach(() => {
  vi.stubEnv("GH_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("GH_APP_ID", "1");
  vi.stubEnv("GH_PRIVATE_KEY", "key");
  vi.stubEnv("GH_APP_SLUG", "upgradelens-test");
  vi.mocked(claimDelivery).mockResolvedValue(true);
  vi.mocked(isOurCommit).mockResolvedValue(false);
  vi.mocked(countRecentRuns).mockResolvedValue(0);
  vi.mocked(claimRun).mockResolvedValue(true);
  vi.mocked(handlePullRequest).mockResolvedValue("commented");
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  background.tasks = [];
});

const expectNothingDone = () => {
  expect(claimDelivery).not.toHaveBeenCalled();
  expect(claimRun).not.toHaveBeenCalled();
  expect(handlePullRequest).not.toHaveBeenCalled();
};

describe("POST /api/github/webhook: signature", () => {
  it("401 and nothing else when the signature is wrong", async () => {
    const { status } = await send(makeEvent(), { signature: await sign("another-secret", JSON.stringify(makeEvent())) });
    expect(status).toBe(401);
    expectNothingDone();
  });

  it("401 when the signature header is missing or malformed", async () => {
    expect((await send(makeEvent(), { signature: null })).status).toBe(401);
    expect((await send(makeEvent(), { signature: "sha256=zz" })).status).toBe(401);
    expect((await send(makeEvent(), { signature: "nonsense" })).status).toBe(401);
    expectNothingDone();
  });

  it("401 when the body was changed after signing (checked on the raw text)", async () => {
    const original = JSON.stringify(makeEvent());
    const signature = await sign(SECRET, original);
    const changed = original.replace('"number":12', '"number":13');
    expect((await send(changed, { signature })).status).toBe(401);
    expectNothingDone();
  });

  it("503 when the webhook secret isn't set on this server", async () => {
    vi.stubEnv("GH_WEBHOOK_SECRET", "");
    expect((await send(makeEvent())).status).toBe(503);
    expectNothingDone();
  });
});

describe("POST /api/github/webhook: which events", () => {
  it("answers GitHub's ping", async () => {
    expect((await send({ zen: "hi" }, { event: "ping" })).status).toBe(200);
  });

  it("ignores other events and other actions", async () => {
    expect((await send(makeEvent(), { event: "push" })).json.result).toMatch(/^ignored/);
    expect((await send(makeEvent({ action: "closed" }))).json.result).toMatch(/^ignored/);
    expect((await send(makeEvent({ action: "labeled" }))).json.result).toMatch(/^ignored/);
    expectNothingDone();
  });

  it("ignores events sent by our own bot (no loops)", async () => {
    const { json } = await send(makeEvent({ sender: { login: "upgradelens-test[bot]" } }));
    expect(json.result).toBe("ignored: sent by our own bot");
    expectNothingDone();
  });

  it("handles opened, synchronize and reopened", async () => {
    for (const action of ["opened", "synchronize", "reopened"]) {
      const { status, json } = await send(makeEvent({ action }));
      expect(status).toBe(202);
      expect(json.result).toBe("accepted");
    }
    expect(handlePullRequest).toHaveBeenCalledTimes(3);
  });
});

describe("POST /api/github/webhook: safety records", () => {
  it("records the delivery first; a redelivery does nothing", async () => {
    vi.mocked(claimDelivery).mockResolvedValue(false);
    const { status, json } = await send(makeEvent(), { delivery: "same-id" });
    expect(status).toBe(200);
    expect(json.result).toBe("duplicate delivery");
    expect(claimDelivery).toHaveBeenCalledWith("same-id");
    expect(claimRun).not.toHaveBeenCalled();
    expect(handlePullRequest).not.toHaveBeenCalled();
  });

  it("ignores a head commit we pushed ourselves", async () => {
    vi.mocked(isOurCommit).mockResolvedValue(true);
    const { json } = await send(makeEvent());
    expect(json.result).toBe("ignored: our own commit");
    expect(isOurCommit).toHaveBeenCalledWith(HEAD);
    expect(handlePullRequest).not.toHaveBeenCalled();
  });

  it("stops at 20 runs per installation per hour", async () => {
    vi.mocked(countRecentRuns).mockResolvedValue(20);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { json } = await send(makeEvent());
    expect(json.result).toBe("ignored: hourly limit reached");
    expect(countRecentRuns).toHaveBeenCalledWith(99);
    expect(claimRun).not.toHaveBeenCalled();
    expect(handlePullRequest).not.toHaveBeenCalled();
  });

  it("handles each PR commit once (repo + PR + head sha)", async () => {
    vi.mocked(claimRun).mockResolvedValue(false);
    const { json } = await send(makeEvent());
    expect(json.result).toBe("already handled");
    expect(claimRun).toHaveBeenCalledWith({ installationId: 99, owner: "o", repo: "r", prNumber: 12, headSha: HEAD });
    expect(handlePullRequest).not.toHaveBeenCalled();
  });

  it("400 without a delivery id", async () => {
    expect((await send(makeEvent(), { delivery: null })).status).toBe(400);
    expectNothingDone();
  });

  it("503 when the database is down, and no work starts", async () => {
    vi.mocked(claimDelivery).mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await send(makeEvent())).status).toBe(503);
    expect(handlePullRequest).not.toHaveBeenCalled();
  });

  it("a failure in the background work is logged, not thrown", async () => {
    vi.mocked(handlePullRequest).mockRejectedValue(new Error("boom"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { status } = await send(makeEvent());
    expect(status).toBe(202);
    expect(logged).toHaveBeenCalledWith("Webhook: PR #12 failed:", "boom");
  });
});
