import { Octokit, RequestError } from "octokit";

const CODE_EXTENSIONS = [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"];
const SKIP_FOLDERS = ["node_modules", "dist", "build", "coverage", "vendor", ".next", "out"];
export const MAX_FILES = 400;
export const MAX_FILE_BYTES = 200 * 1024;

export const octokit = new Octokit({
  auth: process.env.GITHUB_TOKEN,
  throttle: {
    onRateLimit: () => false,
    onSecondaryRateLimit: () => false,
  },
});

export interface RepoFile {
  path: string;
  sha: string;
}

export const parseRepoUrl = (url: string): { owner: string; repo: string } => {
  const [owner, repo] = new URL(url).pathname.split("/").filter(Boolean);
  return { owner, repo: repo.replace(/\.git$/, "") };
};

export const getLatestCommit = async (owner: string, repo: string, branch?: string) => {
  const branchName = branch ?? (await octokit.rest.repos.get({ owner, repo })).data.default_branch;
  const { data } = await octokit.rest.repos.getBranch({ owner, repo, branch: branchName });
  return { branch: branchName, sha: data.commit.sha };
};

export const isCodeFile = (path: string): boolean => {
  if (path.endsWith(".min.js")) return false;
  if (!CODE_EXTENSIONS.some((ext) => path.endsWith(ext))) return false;
  return !path.split("/").some((part) => SKIP_FOLDERS.includes(part));
};

export interface CodeFileList {
  files: RepoFile[];
  truncated: boolean;
}

export const listCodeFiles = async (
  owner: string,
  repo: string,
  sha: string,
  folder?: string,
): Promise<CodeFileList> => {
  const { data } = await octokit.rest.git.getTree({ owner, repo, tree_sha: sha, recursive: "true" });

  const codeFiles: RepoFile[] = [];
  for (const entry of data.tree) {
    if (entry.type !== "blob" || !entry.path || !entry.sha) continue;
    if (folder && !entry.path.startsWith(folder)) continue;
    if (!isCodeFile(entry.path)) continue;
    if ((entry.size ?? 0) > MAX_FILE_BYTES) continue;
    codeFiles.push({ path: entry.path, sha: entry.sha });
  }

  return {
    files: codeFiles.slice(0, MAX_FILES),
    truncated: data.truncated || codeFiles.length > MAX_FILES,
  };
};

export const fetchFile = async (owner: string, repo: string, fileSha: string): Promise<string> => {
  const { data } = await octokit.rest.git.getBlob({ owner, repo, file_sha: fileSha });
  if (data.encoding === "base64") return Buffer.from(data.content, "base64").toString("utf8");
  return data.content;
};

// Finds a file's blob SHA in the tree of a commit. Used when the contents API can't help.
const findBlobSha = async (owner: string, repo: string, sha: string, path: string): Promise<string | null> => {
  const { data } = await octokit.rest.git.getTree({ owner, repo, tree_sha: sha, recursive: "true" });
  const entry = data.tree.find((item) => item.type === "blob" && item.path === path);
  return entry?.sha ?? null;
};

// Reads one file exactly as it was at a commit. The contents API leaves `content`
// empty for files over 1 MB, so then we read the blob instead (the same way the scan does).
// Throws if the file can't be read; rate-limit errors are always passed on.
export const fetchFileAtCommit = async (owner: string, repo: string, sha: string, path: string): Promise<string> => {
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref: sha });
    if (!Array.isArray(data) && data.type === "file" && data.content) {
      return Buffer.from(data.content, "base64").toString("utf8");
    }
  } catch (error) {
    if (isRateLimitError(error)) throw error;
  }

  const blobSha = await findBlobSha(owner, repo, sha, path);
  if (blobSha === null) {
    throw new Error("File not found in the commit's tree.");
  }
  return fetchFile(owner, repo, blobSha);
};

export const isRateLimitError = (err: unknown): boolean => {
  if (!(err instanceof RequestError)) return false;
  const remaining = err.response?.headers["x-ratelimit-remaining"];
  return err.status === 429 ||
    (err.status === 403 && (remaining === "0" || /rate limit/i.test(err.message)));
};

export const toUserError = (err: unknown): string => {
  if (err instanceof RequestError) {
    if (err.status === 404) return "Repo not found, or it's private.";
    if (err.status === 401) return "The server's GitHub token is invalid or expired.";
    if (err.status === 409) return "This repo is empty.";
  }
  if (isRateLimitError(err)) return "GitHub's rate limit was reached. Please try again in a few minutes.";
  return "Couldn't read this repo from GitHub.";
};
