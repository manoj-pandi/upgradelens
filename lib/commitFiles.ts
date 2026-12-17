import type { Octokit } from "octokit";

// One commit with several changed files, made through GitHub's API (no git on our server).
// Shared by "Open PR with fixes" and, later, the pull request webhook.

export interface FileToCommit {
  path: string;
  content: string; // the full new text of the file
}

export interface CommitRequest {
  owner: string;
  repo: string;
  branch: string; // a branch name, e.g. "upgradelens/express-5-abc1234"
  // The commit we expect the branch to point at right now. If someone pushed in
  // the meantime, GitHub refuses the commit, so we never overwrite their work.
  expectedHeadOid: string;
  headline: string;
  body?: string;
  files: FileToCommit[];
}

// Thrown when the branch no longer points at expectedHeadOid.
export class BranchMovedError extends Error {
  constructor() {
    super("The branch changed while UpgradeLens was committing.");
    this.name = "BranchMovedError";
  }
}

const CREATE_COMMIT = `
  mutation ($input: CreateCommitOnBranchInput!) {
    createCommitOnBranch(input: $input) {
      commit { oid }
    }
  }
`;

interface CreateCommitResult {
  createCommitOnBranch: { commit: { oid: string } };
}

// GitHub's wording when expectedHeadOid doesn't match, e.g.
// 'Expected branch to point to "abc…" but it did not. Pull and try again.'
const isBranchMovedError = (error: unknown): boolean => {
  if (!(error instanceof Error) || error.name !== "GraphqlResponseError") return false;
  const errors = (error as Error & { errors?: { message?: string }[] }).errors ?? [];
  return errors.some((item) => /expected branch to point to/i.test(item.message ?? ""));
};

// Returns the new commit's sha.
export const commitFilesToBranch = async (octokit: Octokit, request: CommitRequest): Promise<string> => {
  const input = {
    branch: {
      repositoryNameWithOwner: `${request.owner}/${request.repo}`,
      branchName: request.branch,
    },
    expectedHeadOid: request.expectedHeadOid,
    message: { headline: request.headline, body: request.body },
    fileChanges: {
      // GitHub wants file contents as base64.
      additions: request.files.map((file) => ({
        path: file.path,
        contents: Buffer.from(file.content, "utf8").toString("base64"),
      })),
    },
  };

  try {
    const result = await octokit.graphql<CreateCommitResult>(CREATE_COMMIT, { input: input });
    return result.createCommitOnBranch.commit.oid;
  } catch (error) {
    if (isBranchMovedError(error)) {
      throw new BranchMovedError();
    }
    throw error;
  }
};

// The mode of each file at a commit ("100644" = normal file, "100755" = executable,
// "120000" = symlink). createCommitOnBranch has no way to set a mode and GitHub's docs
// don't say whether it keeps the old one, so callers only change normal files.
export const getFileModes = async (
  octokit: Octokit,
  owner: string,
  repo: string,
  sha: string,
): Promise<Map<string, string>> => {
  const { data } = await octokit.rest.git.getTree({ owner, repo, tree_sha: sha, recursive: "true" });
  const modes = new Map<string, string>();
  for (const entry of data.tree) {
    if (entry.path && entry.mode) modes.set(entry.path, entry.mode);
  }
  return modes;
};

export const NORMAL_FILE_MODE = "100644";
