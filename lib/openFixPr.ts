import { RequestError, type Octokit } from "octokit";
import { BranchMovedError, commitFilesToBranch, getFileModes, NORMAL_FILE_MODE, type FileToCommit } from "./commitFiles";
import type { ComputedFixes } from "./fixes/computeFixes";
import { buildPrContent, type LeftOutFile } from "./fixes/prContent";
import { isRateLimitError } from "./github";
import { getInstallationOctokit } from "./githubApp";
import type { SavedReport } from "./reports";
import { ScanError } from "./scanError";

// "Open PR with fixes": one new branch, one commit with the safe fixes, one pull request.

export type PrState = "open" | "closed" | "merged";

export type PrResult =
  | { status: "created"; number: number; url: string; leftOutFiles: LeftOutFile[] }
  | { status: "exists"; number: number; url: string; state: PrState };

export interface OpenFixPrInput {
  installationId: number; // always from GitHub (getInstallationId), never from the browser
  report: SavedReport;
  computed: ComputedFixes;
  defaultBranch: string;
}

// The app lost access to the repo (uninstalled, or the repo was removed from it).
// The route answers 403 with the install link, so the owner can allow it again.
export class AppAccessError extends ScanError {
  constructor() {
    super("UpgradeLens can't reach this repo anymore. The app may have been removed from it. Allow it again, then try once more.", 403);
  }
}

export const MESSAGES = {
  privateRepo: "Private repositories aren't supported yet.",
  notInstalled: "UpgradeLens isn't allowed on this repo yet. The repo owner or an admin needs to allow it first.",
  noSafeFixes: "This report has no safe auto-fixes, so there's nothing to put in a pull request.",
  branchExists: (branch: string) =>
    `A branch named "${branch}" already exists, but it has no pull request. To keep your work safe, UpgradeLens never overwrites a branch. Delete that branch on GitHub, then try again.`,
  branchMoved: "The branch changed while UpgradeLens was committing, so nothing was committed. Please try again.",
  branchProtected:
    "A branch protection rule or ruleset on this repo blocked UpgradeLens. Allow branches named upgradelens/* to be created, or apply the .patch by hand.",
  archived: "This repo is archived, so it can't receive pull requests.",
  nothingToCommit:
    "Every file with a safe fix is an executable file or a symlink, and UpgradeLens never changes those. Download the .patch and apply it by hand.",
  prFailed:
    "UpgradeLens created the branch with the fixes, but GitHub couldn't open the pull request. You can open it yourself from that branch on GitHub.",
  github: "GitHub returned an error while opening the pull request. Please try again in a few minutes.",
};

export const getFixBranchName = (sha: string): string => {
  return `upgradelens/express-5-${sha.slice(0, 7)}`;
};

const describeMode = (mode: string | undefined): string => {
  if (mode === "100755") return "This file is executable";
  if (mode === "120000") return "This file is a symlink";
  if (mode === undefined) return "UpgradeLens couldn't confirm this file's type";
  return "This is not a normal file";
};

// Turns a GitHub error into a friendly ScanError. Rate limit errors pass through
// unchanged: handleApiError turns those into a 429.
const toPrError = (error: unknown): unknown => {
  if (error instanceof ScanError || isRateLimitError(error)) return error;
  if (error instanceof BranchMovedError) return new ScanError(MESSAGES.branchMoved, 409);

  const message = error instanceof Error ? error.message : "";
  if (/archived/i.test(message)) return new ScanError(MESSAGES.archived, 409);
  if (/protected|ruleset|rule violation/i.test(message)) return new ScanError(MESSAGES.branchProtected, 409);

  if (error instanceof RequestError) {
    if (error.status === 401 || error.status === 404) return new AppAccessError();
    if (error.status === 403 || error.status === 422) return new ScanError(MESSAGES.branchProtected, 409);
  }

  console.error("GitHub error while opening a PR:", message);
  return new ScanError(MESSAGES.github, 502);
};

const isNotFound = (error: unknown): boolean => {
  return error instanceof RequestError && error.status === 404;
};

// Looks for an earlier PR from our branch, in any state (open, closed or merged).
export const findExistingPr = async (octokit: Octokit, owner: string, repo: string, branch: string) => {
  const { data } = await octokit.rest.pulls.list({ owner, repo, head: `${owner}:${branch}`, state: "all", per_page: 1 });
  if (data.length === 0) return null;

  const pr = data[0];
  let state: PrState = "open";
  if (pr.merged_at) {
    state = "merged";
  } else if (pr.state === "closed") {
    state = "closed";
  }
  return { status: "exists" as const, number: pr.number, url: pr.html_url, state: state };
};

const branchExists = async (octokit: Octokit, owner: string, repo: string, branch: string): Promise<boolean> => {
  try {
    await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
};

// Only normal files (mode 100644) go into the commit. Everything else is left out, with a reason.
// Also used by the webhook when it pushes fixes to a pull request's branch.
export const pickFilesToCommit =(computed: ComputedFixes, modes: Map<string, string>) => {
  const files: FileToCommit[] = [];
  const leftOutFiles: LeftOutFile[] = [];
  for (const change of computed.changedFiles) {
    const mode = modes.get(change.path);
    if (mode === NORMAL_FILE_MODE) {
      files.push({ path: change.path, content: change.newContent });
    } else {
      leftOutFiles.push({
        path: change.path,
        reason: `${describeMode(mode)}, and UpgradeLens never changes file types, so its fixes were left out. Apply them from the .patch download.`,
      });
    }
  }
  return { files, leftOutFiles };
};

export const openFixPr = async ({ installationId, report, computed, defaultBranch }: OpenFixPrInput): Promise<PrResult> => {
  const { owner, repo, sha } = report;
  const branch = getFixBranchName(sha);

  try {
    const octokit = (await getInstallationOctokit(installationId)) as Octokit;

    // One PR per commit. If we already opened one (even closed or merged), show it again.
    const existing = await findExistingPr(octokit, owner, repo, branch);
    if (existing) return existing;

    if (await branchExists(octokit, owner, repo, branch)) {
      throw new ScanError(MESSAGES.branchExists(branch), 409);
    }

    const { files, leftOutFiles } = pickFilesToCommit(computed, await getFileModes(octokit, owner, repo, sha));
    if (files.length === 0) {
      throw new ScanError(MESSAGES.nothingToCommit, 400);
    }

    const content = buildPrContent({
      report: report,
      fixes: computed.response,
      committedPaths: new Set(files.map((file) => file.path)),
      leftOutFiles: leftOutFiles,
    });

    // The branch starts at the commit we scanned, so the fixes match the code exactly.
    try {
      await octokit.rest.git.createRef({ owner, repo, ref: `refs/heads/${branch}`, sha: sha });
    } catch (error) {
      // Someone created it a moment ago: same rule, never overwrite it.
      if (error instanceof RequestError && /already exists/i.test(error.message)) {
        throw new ScanError(MESSAGES.branchExists(branch), 409);
      }
      throw error;
    }

    try {
      await commitFilesToBranch(octokit, {
        owner: owner,
        repo: repo,
        branch: branch,
        expectedHeadOid: sha,
        headline: content.title,
        body: `Safe Express 5 fixes by UpgradeLens, based on ${sha}.`,
        files: files,
      });
    } catch (error) {
      // The branch is ours and still empty: remove it so "Try again" works.
      await octokit.rest.git.deleteRef({ owner, repo, ref: `heads/${branch}` }).catch(() => undefined);
      throw error;
    }

    let pr;
    try {
      const response = await octokit.rest.pulls.create({
        owner: owner,
        repo: repo,
        title: content.title,
        body: content.body,
        head: branch,
        base: defaultBranch,
      });
      pr = response.data;
    } catch (error) {
      // The branch now holds our commit. We leave it, so nothing is lost, and say so.
      if (isRateLimitError(error)) throw error;
      console.error("Couldn't open the PR:", error instanceof Error ? error.message : error);
      throw new ScanError(MESSAGES.prFailed, 502);
    }

    return { status: "created", number: pr.number, url: pr.html_url, leftOutFiles: leftOutFiles };
  } catch (error) {
    throw toPrError(error);
  }
};
