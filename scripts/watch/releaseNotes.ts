import semver from "semver";
import { z } from "zod";
import { fetchWithTimeout, type FetchLike } from "./checkVersions";

// Public release notes from GitHub: the Releases list first, History.md if there are none.
// No token is needed. If GITHUB_TOKEN is set (it is in GitHub Actions), it is used for
// a higher rate limit. It is only ever sent to api.github.com and never logged.

const MAX_RELEASE_PAGES = 3; // 300 releases is far more than one major version needs

export interface SourceText {
  url: string; // where a reviewer can read it; the AI must cite one of these
  title: string;
  text: string;
}

// Returns null for 404. Throws a clear error for the rate limit or any other failure.
export const fetchGitHub = async (url: string, fetchFn: FetchLike, accept = "application/vnd.github+json") => {
  const headers: Record<string, string> = { Accept: accept, "User-Agent": "upgradelens-version-watcher" };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchWithTimeout(url, fetchFn, headers);
  if ((response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const when = reset > 0 ? `${new Date(reset * 1000).toISOString().slice(11, 16)} UTC` : "soon";
    const tip = token ? "" : ", or set GITHUB_TOKEN for a higher limit";
    throw new Error(`GitHub's API rate limit was reached (it resets at ${when}). Try again later${tip}.`);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${url}.`);
  return response;
};

// Versions after `from`, up to and including `to`. Prereleases of `to` count
// (5.0.0-beta.2 is between 4.22.3 and 5.0.0): they often hold the breaking-change notes.
const isInRange = (version: string, from: string, to: string): boolean => {
  return semver.gt(version, from) && semver.lte(version, to);
};

const releaseListSchema = z.array(
  z.object({
    tag_name: z.string(),
    body: z.string().nullable(),
    html_url: z.url(),
    draft: z.boolean(),
  }),
);

export const fetchReleaseNotes = async (repo: string, from: string, to: string, fetchFn: FetchLike): Promise<SourceText[]> => {
  const found: { version: string; source: SourceText }[] = [];

  for (let page = 1; page <= MAX_RELEASE_PAGES; page++) {
    const response = await fetchGitHub(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, fetchFn);
    if (!response) return [];
    const releases = releaseListSchema.parse(await response.json());

    for (const release of releases) {
      const version = semver.valid(release.tag_name); // "v5.0.0" → "5.0.0"
      if (release.draft || !version || !release.body || !isInRange(version, from, to)) continue;
      found.push({ version, source: { url: release.html_url, title: `Release notes ${release.tag_name}`, text: release.body } });
    }
    if (releases.length < 100) break; // that was the last page
  }

  // Newest first, so the target version's own notes come first.
  found.sort((a, b) => semver.rcompare(a.version, b.version));
  return found.map((item) => item.source);
};

// History.md uses headings like "5.0.0 / 2024-09-09" underlined with "=====".
export const historySections = (markdown: string, from: string, to: string): string => {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let keeping = false;

  for (let index = 0; index < lines.length; index++) {
    const isHeading = /^=+$/.test(lines[index + 1] ?? "") && lines[index].trim() !== "";
    if (isHeading) {
      const version = semver.valid(lines[index].trim().split(/\s/)[0]);
      keeping = version !== null && isInRange(version, from, to);
    }
    if (keeping) kept.push(lines[index]);
  }
  return kept.join("\n").trim();
};

export const fetchHistory = async (repo: string, from: string, to: string, fetchFn: FetchLike): Promise<SourceText | null> => {
  const response = await fetchGitHub(`https://api.github.com/repos/${repo}/contents/History.md`, fetchFn, "application/vnd.github.raw+json");
  if (!response) return null;
  const text = historySections(await response.text(), from, to);
  if (text === "") return null;
  return { url: `https://github.com/${repo}/blob/HEAD/History.md`, title: "History.md", text: text };
};
