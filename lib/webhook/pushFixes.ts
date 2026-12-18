import type { Octokit } from "octokit";
import { BranchMovedError, commitFilesToBranch, getFileModes } from "../commitFiles";
import type { ComputedFixes } from "../fixes/computeFixes";
import { buildPrTitle, collectItems, type LeftOutFile } from "../fixes/prContent";
import { isRateLimitError } from "../github";
import { MESSAGES, pickFilesToCommit } from "../openFixPr";
import type { SavedReport } from "../reports";
import { SITE_URL } from "../site";
import type { PullRequestEvent } from "./payload";
import { markOurCommit } from "./records";
import type { RepoConfig } from "./repoConfig";

// B2: pushes the safe fixes as ONE commit onto the pull request's own branch.
// Only called for pull requests from the same repo (never forks) in public repos.

export type PushResult =
  | {
      status: "pushed";
      commitSha: string;
      fixedCount: number;
      committedPaths: Set<string>;
      leftOutFiles: LeftOutFile[];
    }
  // The owner turned auto-fixes off in .github/upgradelens.yml.
  | { status: "off"; safeFixCount: number }
  // The branch got a new commit while we were working, so we pushed nothing.
  | { status: "moved"; safeFixCount: number }
  // We chose not to push, or GitHub refused. `reason` is a full sentence for the comment.
  | { status: "skipped"; safeFixCount: number; reason: string };

export const PUSH_REASONS = {
  defaultBranch:
    "This pull request's branch is the repo's default branch, and UpgradeLens never pushes to a default branch. Apply the fixes from the report's .patch download.",
  nothingToCommit: MESSAGES.nothingToCommit,
  protected:
    "A branch protection rule or ruleset blocked the push. Apply the fixes from the report's .patch download.",
  github: "GitHub returned an error while UpgradeLens was pushing. Apply the fixes from the report's .patch download.",
};

// Turns a failed push into a sentence for the comment. Only the error message is logged:
// never the token or file contents.
const pushFailureReason = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "";
  if (/protected|ruleset|rule violation/i.test(message)) return PUSH_REASONS.protected;
  console.error("Webhook: couldn't push fixes:", message);
  return PUSH_REASONS.github;
};

// Returns null when there is nothing to push (no safe fixes), or nothing to say about it.
export const pushFixes = async (
  octokit: Octokit,
  event: PullRequestEvent,
  report: SavedReport,
  computed: ComputedFixes,
  config: RepoConfig,
): Promise<PushResult | null> => {
  const safeFixCount = computed.response.summary.autoFixable;
  if (!config.autofix) {
    // With a note, the settings file couldn't be read: the note already explains it.
    // Without one, the owner turned auto-fixes off on purpose.
    if (config.note) return null;
    return { status: "off", safeFixCount };
  }
  if (safeFixCount === 0) return null;

  const owner = event.repository.owner.login;
  const repo = event.repository.name;
  const branch = event.pull_request.head.ref;
  const headSha = event.pull_request.head.sha;

  // Extra safety: the PR's branch could be the default branch (a PR from main into
  // another branch). We never push there.
  if (branch === event.repository.default_branch) {
    return { status: "skipped", safeFixCount, reason: PUSH_REASONS.defaultBranch };
  }

  let commitSha: string;
  let fixedCount: number;
  let committedPaths: Set<string>;
  let leftOutFiles: LeftOutFile[];
  try {
    // Same rule as "Open PR with fixes": only normal files (no executables or symlinks).
    const picked = pickFilesToCommit(computed, await getFileModes(octokit, owner, repo, headSha));
    if (picked.files.length === 0) {
      return { status: "skipped", safeFixCount, reason: PUSH_REASONS.nothingToCommit };
    }
    leftOutFiles = picked.leftOutFiles;
    committedPaths = new Set(picked.files.map((file) => file.path));
    fixedCount = collectItems({ report, fixes: computed.response, committedPaths, leftOutFiles }).fixedItems.length;

    // expectedHeadOid = the commit we scanned. If anyone pushed since, GitHub refuses
    // and nothing is overwritten.
    commitSha = await commitFilesToBranch(octokit, {
      owner: owner,
      repo: repo,
      branch: branch,
      expectedHeadOid: headSha,
      headline: buildPrTitle(fixedCount),
      body: `Safe Express 5 fixes by UpgradeLens, based on ${headSha}.\n\nReport: ${SITE_URL}/report/${report.id}`,
      files: picked.files,
    });
  } catch (error) {
    if (error instanceof BranchMovedError) return { status: "moved", safeFixCount };
    if (isRateLimitError(error)) throw error;
    return { status: "skipped", safeFixCount, reason: pushFailureReason(error) };
  }

  // Remember our commit, so the "synchronize" event it causes is ignored. (Events sent
  // by our bot are ignored too, so a database hiccup here can't start a loop.)
  try {
    await markOurCommit({ owner, repo, prNumber: event.number, headSha }, commitSha);
  } catch (error) {
    console.error("Webhook: couldn't save our commit sha:", error instanceof Error ? error.message : error);
  }

  return { status: "pushed", commitSha, fixedCount, committedPaths, leftOutFiles };
};
