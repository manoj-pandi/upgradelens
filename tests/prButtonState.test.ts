import { describe, expect, it } from "vitest";
import { readInstallReturn, stateFromInstalledCheck, stateFromPrAnswer } from "@/components/report/prButtonState";

// The project has no component test setup, so these test the button's state logic directly.

const INSTALL_URL = "https://github.com/apps/x/installations/new?state=%2Freport%2Fabc";

describe("readInstallReturn", () => {
  it("reads ?install=done | requested | cancelled and ignores anything else", () => {
    expect(readInstallReturn("?install=done")).toBe("done");
    expect(readInstallReturn("?install=requested")).toBe("requested");
    expect(readInstallReturn("?install=cancelled")).toBe("cancelled");
    expect(readInstallReturn("?install=evil")).toBeNull();
    expect(readInstallReturn("")).toBeNull();
  });
});

describe("stateFromInstalledCheck", () => {
  it("installed → Ready", () => {
    expect(stateFromInstalledCheck({ status: 200, body: { installed: true, installUrl: INSTALL_URL } }, null)).toEqual({ status: "ready" });
  });

  it("installed and a PR already exists → Done with that PR straight away", () => {
    const existingPr = { number: 1, url: "https://github.com/o/r/pull/1", state: "open" };
    expect(stateFromInstalledCheck({ status: 200, body: { installed: true, installUrl: INSTALL_URL, existingPr } }, null)).toEqual({
      status: "exists",
      ...existingPr,
    });
  });

  it("not installed → Allow button with the install link", () => {
    expect(stateFromInstalledCheck({ status: 200, body: { installed: false, installUrl: INSTALL_URL } }, null)).toEqual({
      status: "notInstalled",
      installUrl: INSTALL_URL,
    });
  });

  it("back from GitHub with ?install=requested → Request sent", () => {
    expect(stateFromInstalledCheck({ status: 200, body: { installed: false, installUrl: INSTALL_URL } }, "requested")).toEqual({
      status: "requested",
      installUrl: INSTALL_URL,
    });
  });

  it("back with ?install=done and now installed → Ready", () => {
    expect(stateFromInstalledCheck({ status: 200, body: { installed: true } }, "done")).toEqual({ status: "ready" });
  });

  it("app not set up on this server (503) → hidden", () => {
    expect(stateFromInstalledCheck({ status: 503, body: { error: "x" } }, null)).toEqual({ status: "hidden" });
  });

  it("other errors → Error with the server's message and a re-check", () => {
    expect(stateFromInstalledCheck({ status: 429, body: { error: "Too many" } }, null)).toEqual({
      status: "error",
      message: "Too many",
      retry: "check",
    });
  });
});

describe("stateFromPrAnswer", () => {
  it("created → Done with the PR link", () => {
    const body = { status: "created", number: 7, url: "https://github.com/o/r/pull/7", leftOutFiles: [] };
    expect(stateFromPrAnswer({ status: 201, body })).toEqual({ ...body });
  });

  it("existing PR → Done with its state", () => {
    const body = { status: "exists", number: 3, url: "https://github.com/o/r/pull/3", state: "merged" };
    expect(stateFromPrAnswer({ status: 200, body })).toEqual(body);
  });

  it("403 with an install link → Allow button again", () => {
    expect(stateFromPrAnswer({ status: 403, body: { error: "x", installUrl: INSTALL_URL } })).toEqual({
      status: "notInstalled",
      installUrl: INSTALL_URL,
    });
  });

  it("other errors → Error with Try again (opens again)", () => {
    expect(stateFromPrAnswer({ status: 409, body: { error: "Branch moved" } })).toEqual({
      status: "error",
      message: "Branch moved",
      retry: "open",
    });
    expect(stateFromPrAnswer({ status: 500, body: null })).toEqual({
      status: "error",
      message: "Couldn't open the pull request.",
      retry: "open",
    });
  });
});
