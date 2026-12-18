import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestError } from "octokit";
import { CONFIG_NOTES, parseConfig, readRepoConfig } from "@/lib/webhook/repoConfig";

const SHA = "a".repeat(40);

const requestError = (status: number) =>
  new RequestError("GitHub error", status, {
    request: { method: "GET", url: "https://api.github.com/x", headers: {} },
    response: { status, url: "https://api.github.com/x", headers: {}, data: {} },
  });

// A fake Octokit whose getContent gives back `answer` (or throws it).
const fakeOctokit = (answer: unknown) => ({
  rest: {
    repos: {
      getContent: vi.fn(async () => {
        if (answer instanceof Error) throw answer;
        return { data: answer };
      }),
    },
  },
});

const file = (text: string) => ({
  type: "file",
  size: text.length,
  content: Buffer.from(text).toString("base64"),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseConfig", () => {
  it("reads autofix: false and autofix: true", () => {
    expect(parseConfig("autofix: false")).toEqual({ autofix: false, note: null });
    expect(parseConfig("autofix: true")).toEqual({ autofix: true, note: null });
  });

  it("an empty file, or one with only comments, means the defaults", () => {
    expect(parseConfig("")).toEqual({ autofix: true, note: null });
    expect(parseConfig("# nothing here yet\n")).toEqual({ autofix: true, note: null });
    expect(parseConfig("{}")).toEqual({ autofix: true, note: null });
  });

  it("invalid files fall back to the defaults, with a note", () => {
    const invalid = { autofix: true, note: CONFIG_NOTES.invalid };
    expect(parseConfig("autofx: false")).toEqual(invalid); // typo: unknown key
    expect(parseConfig("autofix: maybe")).toEqual(invalid); // not true/false
    expect(parseConfig('autofix: "false"')).toEqual(invalid); // a string, not a boolean
    expect(parseConfig("autofix: [false")).toEqual(invalid); // broken YAML
    expect(parseConfig("- autofix")).toEqual(invalid); // a list, not settings
  });
});

describe("readRepoConfig", () => {
  it("reads .github/upgradelens.yml at the given commit", async () => {
    const octokit = fakeOctokit(file("autofix: false\n"));
    expect(await readRepoConfig(octokit as never, "o", "r", SHA)).toEqual({ autofix: false, note: null });
    expect(octokit.rest.repos.getContent).toHaveBeenCalledWith({ owner: "o", repo: "r", path: ".github/upgradelens.yml", ref: SHA });
  });

  it("no file (404) → the defaults, with no note", async () => {
    expect(await readRepoConfig(fakeOctokit(requestError(404)) as never, "o", "r", SHA)).toEqual({ autofix: true, note: null });
  });

  it("a folder or a huge file → invalid", async () => {
    const invalid = { autofix: true, note: CONFIG_NOTES.invalid };
    expect(await readRepoConfig(fakeOctokit([]) as never, "o", "r", SHA)).toEqual(invalid);
    expect(await readRepoConfig(fakeOctokit(file(`# ${"x".repeat(20000)}`)) as never, "o", "r", SHA)).toEqual(invalid);
  });

  it("GitHub can't read it → no auto-fixes this time, to be safe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await readRepoConfig(fakeOctokit(requestError(500)) as never, "o", "r", SHA)).toEqual({
      autofix: false,
      note: CONFIG_NOTES.unreadable,
    });
  });
});
