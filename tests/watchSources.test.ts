import { afterEach, describe, expect, it, vi } from "vitest";
import { previousMajorVersion } from "@/scripts/watch/buildDraft";
import type { FetchLike } from "@/scripts/watch/checkVersions";
import { capSources } from "@/scripts/watch/collect";
import { apiName, compareRules } from "@/scripts/watch/matchRules";
import { fetchGitHub, fetchReleaseNotes, historySections } from "@/scripts/watch/releaseNotes";
import { declaredNames, diffNames, matchingTypesVersion } from "@/scripts/watch/typesDiff";

// No real network: GitHub answers are fakes.

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("which versions to compare", () => {
  it("compares from the newest stable version of the previous major", () => {
    const versions = ["4.21.2", "4.22.3", "5.0.0-beta.1", "5.0.0", "5.3.0"];
    expect(previousMajorVersion(versions, "5.0.0")).toBe("4.22.3");
    expect(previousMajorVersion([...versions, "6.0.0"], "6.0.0")).toBe("5.3.0");
    expect(previousMajorVersion(["5.0.0"], "5.0.0")).toBeNull();
  });

  it("picks the types version with the same major", () => {
    const types = ["4.17.21", "4.17.25", "5.0.0", "5.0.6", "5.1.0-beta"];
    expect(matchingTypesVersion(types, "4.22.3")).toBe("4.17.25");
    expect(matchingTypesVersion(types, "5.0.0")).toBe("5.0.6");
    expect(matchingTypesVersion(types, "6.0.0")).toBeNull();
  });
});

describe("release notes", () => {
  const releases = [
    { tag_name: "v5.1.0", body: "too new", html_url: "https://github.com/o/r/releases/tag/v5.1.0", draft: false },
    { tag_name: "v5.0.0", body: "Removed app.del", html_url: "https://github.com/o/r/releases/tag/v5.0.0", draft: false },
    { tag_name: "5.0.0-beta.2", body: "Removed req.param", html_url: "https://github.com/o/r/releases/tag/5.0.0-beta.2", draft: false },
    { tag_name: "v5.0.1-draft", body: "draft", html_url: "https://github.com/o/r/releases/tag/x", draft: true },
    { tag_name: "v4.22.3", body: "old", html_url: "https://github.com/o/r/releases/tag/v4.22.3", draft: false },
  ];

  it("keeps the releases after `from` up to `to`, prereleases included, newest first", async () => {
    const fetchFn: FetchLike = vi.fn(async () => new Response(JSON.stringify(releases), { status: 200 }));
    const notes = await fetchReleaseNotes("o/r", "4.22.3", "5.0.0", fetchFn);
    expect(notes.map((note) => note.title)).toEqual(["Release notes v5.0.0", "Release notes 5.0.0-beta.2"]);
  });

  it("History.md: only the sections in the range", () => {
    const history = ["5.1.0 / 2025-01-01", "==================", "", "* too new", "", "5.0.0 / 2024-09-09", "==================", "", "* remove app.del", "", "4.22.3", "======", "", "* old"].join("\n");
    const text = historySections(history, "4.22.3", "5.0.0");
    expect(text).toContain("remove app.del");
    expect(text).not.toContain("too new");
    expect(text).not.toContain("old");
  });

  it("GitHub's rate limit: a clear error with the reset time", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const fetchFn: FetchLike = vi.fn(
      async () =>
        new Response("{}", {
          status: 403,
          headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Date.UTC(2026, 11, 21, 14, 30) / 1000) },
        }),
    );
    await expect(fetchGitHub("https://api.github.com/x", fetchFn)).rejects.toThrow(
      "GitHub's API rate limit was reached (it resets at 14:30 UTC). Try again later, or set GITHUB_TOKEN for a higher limit.",
    );
  });

  it("uses GITHUB_TOKEN when it is set (Actions), and only as a header", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    const fetchFn: FetchLike = vi.fn(async () => new Response("[]", { status: 200 }));
    await fetchGitHub("https://api.github.com/x", fetchFn);
    const init = vi.mocked(fetchFn).mock.calls[0][1];
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
  });

  it("a missing file (404) is null, not an error", async () => {
    const fetchFn: FetchLike = vi.fn(async () => new Response("", { status: 404 }));
    expect(await fetchGitHub("https://api.github.com/x", fetchFn)).toBeNull();
  });
});

describe("type definition diff", () => {
  const OLD = `
    declare namespace core {
      interface Request { param(name: string): string; params: any; acceptsCharset(c: string): string; }
      interface Response { sendfile(path: string): void; send(body: any): this; }
    }
    export function oldHelper(): void;
  `;
  const NEW = `
    declare namespace core {
      interface Request { params: any; acceptsCharsets(c: string): string; }
      interface Response { sendFile(path: string): void; send(body: any): this; }
    }
  `;

  it("lists removed and added names, including methods", () => {
    expect(diffNames(declaredNames(OLD), declaredNames(NEW))).toEqual({
      removed: ["core.Request.acceptsCharset", "core.Request.param", "core.Response.sendfile", "oldHelper"],
      added: ["core.Request.acceptsCharsets", "core.Response.sendFile"],
    });
  });
});

describe("size cap", () => {
  const source = (title: string, length: number) => ({ url: `https://x.dev/${title}`, title, text: "a".repeat(length) });

  it("everything fits: nothing is cut", () => {
    const capped = capSources([source("a", 10), source("b", 10)], 100);
    expect(capped.cut).toBe(false);
    expect(capped.info.map((item) => item.chars)).toEqual([10, 10]);
  });

  it("cuts the source that crosses the limit and leaves out the rest, and says so", () => {
    const capped = capSources([source("a", 60), source("b", 60), source("c", 10)], 100);
    expect(capped.cut).toBe(true);
    expect(capped.sent.map((item) => item.text.length)).toEqual([60, 40]);
    expect(capped.info.map((item) => [item.title, item.chars, item.cut])).toEqual([
      ["a", 60, false],
      ["b", 40, true],
      ["c", 0, true],
    ]);
  });
});

describe("compare drafts with real rules", () => {
  it("finds the object + method name", () => {
    expect(apiName("app.del()")).toBe("app.del");
    expect(apiName("req.acceptsCharset() & co.")).toBe("req.acceptscharset");
    expect(apiName("res.sendFile(path)")).toBe("res.sendfile");
    expect(apiName("req.query.page = 1")).toBe("req.query");
    expect(apiName("express.urlencoded()")).toBe("express.urlencoded");
    expect(apiName("'/files/*'  '/:id?'")).toBeNull();
    expect(apiName("del()")).toBeNull(); // no object: nothing to match on
  });

  it("the object matters: express.query isn't req.query, app.param isn't req.param", () => {
    const real = [
      { id: "R3", api: "req.param(name)" },
      { id: "C2", api: "req.query.page = 1" },
    ];
    const drafts = [
      { id: "D6", api: "express.query" },
      { id: "D18", api: "app.param(fn)" },
      { id: "D21", api: "app.param(':name', fn)" },
      { id: "D19", api: "req.param(name)" },
      { id: "D8", api: "req.query" },
    ];
    const result = compareRules(drafts, real);
    expect(result.matches).toEqual([
      { draftId: "D19", realIds: ["R3"] },
      { draftId: "D8", realIds: ["C2"] },
    ]);
    expect(result.extra.map((item) => item.id)).toEqual(["D6", "D18", "D21"]);
    expect(result.missed).toEqual([]);
  });

  it("counts matched, missed and extra (a draft may match two real rules)", () => {
    const real = [
      { id: "R1", api: "app.del()" },
      { id: "R6", api: "res.send(body, status)" },
      { id: "R7", api: "res.send(status)" },
      { id: "R3", api: "req.param(name)" },
      { id: "C1", api: "'/files/*'  '/:id?'" },
    ];
    const drafts = [
      { id: "D1", api: "app.del(path, handler)" },
      { id: "D2", api: "res.send(status)" },
      { id: "D3", api: "req.host" },
    ];
    const result = compareRules(drafts, real);
    expect(result.matches).toEqual([
      { draftId: "D1", realIds: ["R1"] },
      { draftId: "D2", realIds: ["R6", "R7"] },
    ]);
    expect(result.missed.map((item) => item.id)).toEqual(["R3"]);
    expect(result.extra.map((item) => item.id)).toEqual(["D3"]);
    expect(result.unnamed.map((item) => item.id)).toEqual(["C1"]);
  });
});
