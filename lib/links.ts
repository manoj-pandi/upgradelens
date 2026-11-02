const GITHUB = "https://github.com";

export const repoLink = (owner: string, repo: string): string => `${GITHUB}/${owner}/${repo}`;

export const commitLink = (owner: string, repo: string, sha: string): string =>
  `${repoLink(owner, repo)}/commit/${sha}`;

export const fileLink = (owner: string, repo: string, sha: string, path: string, line?: number): string => {
  const link = `${repoLink(owner, repo)}/blob/${sha}/${encodeURI(path)}`;

  if (line) {
    return `${link}#L${line}`;
  }
  return link;
};
