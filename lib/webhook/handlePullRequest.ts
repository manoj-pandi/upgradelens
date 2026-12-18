import { RequestError, type Octokit } from "octokit";
import { computeFixes, type ComputedFixes } from "../fixes/computeFixes";
import { isRateLimitError } from "../github";
import { getInstallationOctokit } from "../githubApp";
import { findReport, saveReport, type SavedReport } from "../reports";
import { ScanError } from "../scanError";
import { scanRepo } from "../scanRepo";
import { buildErrorComment, buildPrivateRepoComment, buildUpgradeComment, upsertComment } from "./comment";
import { isExpressUpgrade, readExpressRange } from "./detectUpgrade";
import { getBotLogin, isFromFork, type PullRequestEvent } from "./payload";
import { pushFixes, type PushResult } from "./pushFixes";
import { hasNewerRun } from "./records";
import { readRepoConfig, type RepoConfig } from "./repoConfig";

// Runs AFTER the webhook already answered GitHub (Next.js after()), so it may take
// longer than GitHub's 10-second limit. It keeps ONE comment up to date and, for
// pull requests from the same repo, pushes the safe fixes as one commit.

export type PrOutcome =
  | "private"
  | "not-an-upgrade"
  | "fork-moved"
  | "commented"
  | "pushed"
  | "branch-moved"
  | "scan-error";

// The root package.json at a commit, as text. null when it doesn't exist.
const readPackageJson = async (octokit: Octokit, owner: string, repo: string, ref: string): Promise<string | null> => {
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path: "package.json", ref: ref });
    if (Array.isArray(data) || data.type !== "file" || typeof data.content !== "string") return null;
    return Buffer.from(data.content, "base64").toString("utf8");
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return null;
    throw error;
  }
};

// A fork's commits are reachable in the base repo through refs/pull/<number>/head.
// We only go on if that ref still points at the commit this event is about; if the
// author pushed again, a newer event will handle the newer commit.
const forkRefMatches = async (octokit: Octokit, owner: string, repo: string, prNumber: number, sha: string) => {
  const { data } = await octokit.rest.git.getRef({ owner, repo, ref: `pull/${prNumber}/head` });
  return data.object.sha.toLowerCase() === sha.toLowerCase();
};

// Reuses the saved report for this exact commit, or scans it now and saves it.
const getOrCreateReport = async (owner: string, repo: string, branch: string, sha: string): Promise<SavedReport> => {
  const key = { owner, repo, sha: sha.toLowerCase(), folder: "" };
  const existing = await findReport(key);
  if (existing) return existing;

  const result = await scanRepo({ owner, repo, branch, sha: sha.toLowerCase() });
  await saveReport(result);
  const saved = await findReport(key);
  if (!saved) throw new Error("The report was saved but couldn't be read back.");
  return saved;
};

// If the fixes can't be worked out, the comment goes without them and nothing is pushed.
const getComputedFixes = async (report: SavedReport): Promise<ComputedFixes | null> => {
  try {
    return await computeFixes(report);
  } catch (error) {
    if (isRateLimitError(error)) throw error;
    console.error("Webhook: couldn't work out fixes:", error instanceof Error ? error.message : error);
    return null;
  }
};

export const handlePullRequest = async (event: PullRequestEvent): Promise<PrOutcome> => {
  const owner = event.repository.owner.login;
  const repo = event.repository.name;
  const prNumber = event.number;
  const headSha = event.pull_request.head.sha;
  const target = { owner, repo, prNumber, botLogin: getBotLogin() };

  // The installation id comes from a payload whose signature we verified: GitHub sent it.
  const octokit = (await getInstallationOctokit(event.installation.id)) as Octokit;

  // Reports must never expose private code. One short comment, nothing else.
  if (event.repository.private) {
    await upsertComment(octokit, target, buildPrivateRepoComment());
    return "private";
  }

  const fromFork = isFromFork(event);
  if (fromFork && !(await forkRefMatches(octokit, owner, repo, prNumber, headSha))) {
    return "fork-moved";
  }

  // Both commits are read from the base repo (for a fork, through refs/pull/<n>/head).
  const baseRange = readExpressRange(await readPackageJson(octokit, owner, repo, event.pull_request.base.sha));
  const headRange = readExpressRange(await readPackageJson(octokit, owner, repo, headSha));
  if (!isExpressUpgrade(baseRange, headRange)) {
    return "not-an-upgrade";
  }

  try {
    const report = await getOrCreateReport(owner, repo, event.pull_request.head.ref, headSha);
    const computed = await getComputedFixes(report);

    // Forks: comment only, we never push to someone else's repo, so their settings aren't read.
    let config: RepoConfig | null = null;
    let push: PushResult | null = null;
    if (computed && !fromFork) {
      config = await readRepoConfig(octokit, owner, repo, headSha);
      push = await pushFixes(octokit, event, report, computed, config);
    }

    // The branch moved on. If a newer commit already has its own run, that run owns
    // the comment, so we leave it alone instead of writing older news over it.
    if (push?.status === "moved" && (await hasNewerRun({ owner, repo, prNumber, headSha }))) {
      return "branch-moved";
    }

    const body = buildUpgradeComment({
      report: report,
      fixes: computed ? computed.response : null,
      push: push,
      configNote: config ? config.note : null,
      baseRange: baseRange as string,
      headRange: headRange as string,
      fromFork: fromFork,
    });
    await upsertComment(octokit, target, body);
    if (push?.status === "pushed") return "pushed";
    if (push?.status === "moved") return "branch-moved";
    return "commented";
  } catch (error) {
    // Scan problems we can explain (no JS files, too many files…) go into the comment.
    // Anything else (including GitHub's rate limit) is only logged.
    if (error instanceof ScanError && !isRateLimitError(error) && error.status !== 429) {
      await upsertComment(octokit, target, buildErrorComment(headSha, error.message));
      return "scan-error";
    }
    throw error;
  }
};
