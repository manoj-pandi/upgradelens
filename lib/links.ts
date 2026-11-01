// Builds links to github.com for the report page: the repo, the scanned commit, and one exact line of a file.
// We always link to the commit sha (not the branch), so the line numbers match the code we scanned
// even after the repo changes.

const GITHUB = "https://github.com";

// https://github.com/owner/repo
export const repoLink = (owner: string, repo: string): string => `${GITHUB}/${owner}/${repo}`;

// https://github.com/owner/repo/commit/abc123...
export const commitLink = (owner: string, repo: string, sha: string): string =>
  `${repoLink(owner, repo)}/commit/${sha}`;

// https://github.com/owner/repo/blob/abc123.../src/app.js        (whole file)
// https://github.com/owner/repo/blob/abc123.../src/app.js#L12    (one line, when `line` is given)
export const fileLink = (owner: string, repo: string, sha: string, path: string, line?: number): string => {
  // encodeURI keeps the "/" in the path but escapes spaces and other unsafe characters.
  const link = `${repoLink(owner, repo)}/blob/${sha}/${encodeURI(path)}`;

  // "#L12" at the end makes GitHub jump to line 12 and highlight it.
  if (line) {
    return `${link}#L${line}`;
  }
  return link;
};
