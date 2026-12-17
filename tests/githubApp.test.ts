import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";

vi.mock("@/lib/scanLimit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scanLimit")>()),
  checkRateLimit: vi.fn(),
}));

import { GET as installedGET } from "@/app/api/github/installed/route";
import { ScanError } from "@/lib/scanError";
import { checkRateLimit } from "@/lib/scanLimit";
import { GET as setupGET } from "@/app/api/github/setup/route";
import {
  getGitHubApp,
  getInstallUrl,
  getInstallationId,
  isGitHubAppConfigured,
  readPrivateKey,
  toSafeReturnPath,
} from "@/lib/githubApp";

const REPORT_ID = "0123456789abcdef01234567";

const githubError = (status: number, headers: Record<string, string> = {}) =>
  new RequestError("error", status, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status, url: "https://api.github.com/x", headers, data: {} },
  });

// Fake values only: no test ever talks to the real GitHub API.
const setAppEnv = () => {
  vi.stubEnv("GH_APP_ID", "123");
  vi.stubEnv("GH_PRIVATE_KEY", "-----BEGIN RSA PRIVATE KEY-----\\nfake\\n-----END RSA PRIVATE KEY-----\\n");
  vi.stubEnv("GH_APP_SLUG", "upgradelens-test");
};

const mockInstallation = () => vi.spyOn(getGitHubApp().octokit.rest.apps, "getRepoInstallation");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("readPrivateKey", () => {
  it("turns written-out \\n into real line breaks", () => {
    expect(readPrivateKey("-----BEGIN-----\\nabc\\n-----END-----")).toBe("-----BEGIN-----\nabc\n-----END-----");
  });

  it("leaves a key that already has real line breaks alone", () => {
    expect(readPrivateKey("a\nb")).toBe("a\nb");
  });
});

describe("isGitHubAppConfigured", () => {
  it("needs all three env vars", () => {
    vi.stubEnv("GH_APP_ID", "123");
    vi.stubEnv("GH_PRIVATE_KEY", "");
    vi.stubEnv("GH_APP_SLUG", "x");
    expect(isGitHubAppConfigured()).toBe(false);

    setAppEnv();
    expect(isGitHubAppConfigured()).toBe(true);
  });
});

describe("getInstallationId", () => {
  beforeEach(setAppEnv);

  it("returns the id GitHub reports for the repo", async () => {
    const call = mockInstallation().mockResolvedValue({ data: { id: 42 } } as never);

    await expect(getInstallationId("o", "r")).resolves.toBe(42);
    expect(call).toHaveBeenCalledWith({ owner: "o", repo: "r" });
  });

  it("returns null when the app isn't installed (404)", async () => {
    mockInstallation().mockRejectedValue(githubError(404));
    await expect(getInstallationId("o", "r")).resolves.toBeNull();
  });

  it("passes other errors on", async () => {
    mockInstallation().mockRejectedValue(githubError(500));
    await expect(getInstallationId("o", "r")).rejects.toBeInstanceOf(RequestError);
  });
});

describe("getInstallUrl and toSafeReturnPath", () => {
  it("builds the install link with the report path as state", () => {
    setAppEnv();
    expect(getInstallUrl(`/report/${REPORT_ID}`)).toBe(
      `https://github.com/apps/upgradelens-test/installations/new?state=%2Freport%2F${REPORT_ID}`,
    );
  });

  it("only allows our own report pages as a return path", () => {
    expect(toSafeReturnPath(`/report/${REPORT_ID}`)).toBe(`/report/${REPORT_ID}`);
    for (const bad of [null, "", "https://evil.example", "//evil.example", "/report/abc", `/report/${REPORT_ID}/x`, "/admin"]) {
      expect(toSafeReturnPath(bad)).toBe("/");
    }
  });
});

describe("GET /api/github/setup", () => {
  const callSetup = (query: string) => setupGET(new Request(`http://localhost/api/github/setup?${query}`));

  it("sends the visitor back to their report with ?install=done", () => {
    const response = callSetup(`installation_id=1&setup_action=install&state=%2Freport%2F${REPORT_ID}`);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`http://localhost/report/${REPORT_ID}?install=done`);
  });

  it("treats an update as done, and an admin request as requested", () => {
    expect(callSetup(`setup_action=update&state=%2Freport%2F${REPORT_ID}`).headers.get("location")).toContain("install=done");
    expect(callSetup(`setup_action=request&state=%2Freport%2F${REPORT_ID}`).headers.get("location")).toContain("install=requested");
  });

  it("anything else counts as cancelled", () => {
    expect(callSetup(`state=%2Freport%2F${REPORT_ID}`).headers.get("location")).toContain("install=cancelled");
  });

  it("never redirects to another site", () => {
    const location = callSetup("setup_action=install&state=https%3A%2F%2Fevil.example").headers.get("location");
    expect(location).toBe("http://localhost/?install=done");
  });
});

describe("GET /api/github/installed", () => {
  const callInstalled = async (query: string) => {
    const response = await installedGET(new Request(`http://localhost/api/github/installed?${query}`));
    return { status: response.status, json: await response.json() };
  };

  it("400 for an invalid owner or repo", async () => {
    expect((await callInstalled("owner=a/b&repo=r")).status).toBe(400);
    expect((await callInstalled("owner=o")).status).toBe(400);
  });

  it("503 when the app's env vars are missing", async () => {
    vi.stubEnv("GH_APP_ID", "");
    const { status, json } = await callInstalled("owner=o&repo=r");
    expect(status).toBe(503);
    expect(json.error).toContain("GitHub App");
  });

  it("installed: true, with an install link back to the report", async () => {
    setAppEnv();
    mockInstallation().mockResolvedValue({ data: { id: 7 } } as never);

    const { status, json } = await callInstalled(`owner=o&repo=r&reportId=${REPORT_ID}`);
    expect(status).toBe(200);
    expect(json).toEqual({
      installed: true,
      installUrl: `https://github.com/apps/upgradelens-test/installations/new?state=%2Freport%2F${REPORT_ID}`,
    });
  });

  it("installed: false when GitHub says 404", async () => {
    setAppEnv();
    mockInstallation().mockRejectedValue(githubError(404));

    const { json } = await callInstalled("owner=o&repo=r");
    expect(json.installed).toBe(false);
    expect(json.installUrl).toContain("state=%2F");
  });

  it("counts each check against the visitor's 'installed' limit", async () => {
    setAppEnv();
    mockInstallation().mockResolvedValue({ data: { id: 7 } } as never);

    await callInstalled("owner=o&repo=r");
    expect(checkRateLimit).toHaveBeenCalledWith("unknown", "installed");
  });

  it("429 and no GitHub call when the visitor hit the hourly limit", async () => {
    setAppEnv();
    vi.mocked(checkRateLimit).mockRejectedValueOnce(new ScanError("Too many checks", 429));
    const call = mockInstallation();

    const { status, json } = await callInstalled("owner=o&repo=r");
    expect(status).toBe(429);
    expect(json.error).toBe("Too many checks");
    expect(call).not.toHaveBeenCalled();
  });

  it("429 when GitHub's rate limit is hit", async () => {
    setAppEnv();
    mockInstallation().mockRejectedValue(githubError(403, { "x-ratelimit-remaining": "0" }));

    expect((await callInstalled("owner=o&repo=r")).status).toBe(429);
  });
});
