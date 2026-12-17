import { RequestError } from "octokit";
import { errorResponse, handleApiError, readJson } from "@/lib/apiErrors";
import { computeFixes } from "@/lib/fixes/computeFixes";
import { octokit } from "@/lib/github";
import { GITHUB_APP_NOT_CONFIGURED, getInstallUrl, getInstallationId, isGitHubAppConfigured } from "@/lib/githubApp";
import { AppAccessError, MESSAGES, openFixPr } from "@/lib/openFixPr";
import { findReport } from "@/lib/reports";
import { checkRateLimit, getClientIp } from "@/lib/scanLimit";
import { fixRequestSchema } from "@/lib/validation";

export const maxDuration = 60;

// The install link sends the visitor back to this report afterwards.
const notInstalled = (message: string, reportId: string | null) => {
  let returnPath = "/";
  if (reportId) returnPath = `/report/${reportId}`;
  return Response.json({ error: message, installUrl: getInstallUrl(returnPath) }, { status: 403 });
};

// Public facts about the repo, read fresh from GitHub (never from the browser).
const getRepoInfo = async (owner: string, repo: string) => {
  try {
    const { data } = await octokit.rest.repos.get({ owner, repo });
    return { private: data.private, archived: data.archived, defaultBranch: data.default_branch };
  } catch (error) {
    // Our token can't see private repos, so "not found" means missing or private: refuse both.
    if (error instanceof RequestError && error.status === 404) return null;
    throw error;
  }
};

// POST /api/fix/pr  { owner, repo, commitSha, folder? }
// Opens one pull request with the safe auto-fixes for a commit we already scanned.
export const POST = async (request: Request) => {
  const body = await readJson(request);
  if (body === undefined) {
    return errorResponse(400, 'Send JSON like { "owner": "...", "repo": "...", "commitSha": "..." }.');
  }

  const parsed = fixRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, parsed.error.issues[0].message);
  }
  const { owner, repo, commitSha, folder } = parsed.data;

  if (!isGitHubAppConfigured()) {
    return errorResponse(503, GITHUB_APP_NOT_CONFIGURED);
  }

  let reportId: string | null = null;
  try {
    await checkRateLimit(getClientIp(request), "pr");

    // Reports must never expose private code, so private repos are refused outright.
    const repoInfo = await getRepoInfo(owner, repo);
    if (repoInfo === null || repoInfo.private) {
      return errorResponse(403, MESSAGES.privateRepo);
    }
    if (repoInfo.archived) {
      return errorResponse(409, MESSAGES.archived);
    }

    // Only commits we scanned ourselves. Its id also gives the install link its way back.
    const report = await findReport({ owner, repo, sha: commitSha.toLowerCase(), folder: folder ?? "" });
    if (!report) {
      return errorResponse(404, "This commit hasn't been scanned yet. Scan the repo first.");
    }
    reportId = report.id;

    // Asked from GitHub every time. An installation id from the browser is never used.
    const installationId = await getInstallationId(owner, repo);
    if (installationId === null) {
      return notInstalled(MESSAGES.notInstalled, reportId);
    }

    // Recomputed on the server from files read again from GitHub at the scanned commit.
    const computed = await computeFixes(report);
    if (computed.response.summary.autoFixable === 0) {
      return errorResponse(400, MESSAGES.noSafeFixes);
    }

    const result = await openFixPr({
      installationId: installationId,
      report: report,
      computed: computed,
      defaultBranch: repoInfo.defaultBranch,
    });
    return Response.json(result, { status: result.status === "created" ? 201 : 200 });
  } catch (error) {
    if (error instanceof AppAccessError) {
      return notInstalled(error.message, reportId);
    }
    return handleApiError(error, "pull request");
  }
};
