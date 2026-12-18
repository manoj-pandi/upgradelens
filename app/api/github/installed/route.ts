import { errorResponse, handleApiError } from "@/lib/apiErrors";
import type { Octokit } from "octokit";
import {
  GITHUB_APP_NOT_CONFIGURED,
  getInstallUrl,
  getInstallationId,
  getInstallationOctokit,
  isGitHubAppConfigured,
} from "@/lib/githubApp";
import { findExistingPr, getFixBranchName } from "@/lib/openFixPr";
import { checkRateLimit, getClientIp } from "@/lib/scanLimit";
import { installedQuerySchema } from "@/lib/validation";

// Looks for a PR we already opened for this commit (open, closed or merged), with the
// installation's own token. If GitHub can't answer, the button simply shows "Open PR with
// fixes", and opening it runs the same check again, so nothing is ever duplicated.
const lookUpExistingPr = async (installationId: number, owner: string, repo: string, sha: string) => {
  try {
    const octokit = (await getInstallationOctokit(installationId)) as Octokit;
    const existing = await findExistingPr(octokit, owner, repo, getFixBranchName(sha.toLowerCase()));
    if (!existing) return null;
    return { number: existing.number, url: existing.url, state: existing.state };
  } catch (error) {
    console.error("Couldn't look up an existing PR:", error instanceof Error ? error.message : error);
    return null;
  }
};

// GET /api/github/installed?owner=…&repo=…&reportId=…&sha=…
// → { installed: boolean, installUrl: string, existingPr?: { number, url, state } }
// Always asks GitHub, so the answer can't be faked from the browser.
export const GET = async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const parsed = installedQuerySchema.safeParse({
    owner: params.get("owner") ?? undefined,
    repo: params.get("repo") ?? undefined,
    reportId: params.get("reportId") ?? undefined,
    sha: params.get("sha") ?? undefined,
  });
  if (!parsed.success) {
    return errorResponse(400, parsed.error.issues[0].message);
  }
  const { owner, repo, reportId, sha } = parsed.data;

  if (!isGitHubAppConfigured()) {
    return errorResponse(503, GITHUB_APP_NOT_CONFIGURED);
  }

  let returnPath = "/";
  if (reportId) {
    returnPath = `/report/${reportId}`;
  }

  try {
    // Every check is a GitHub API call, so one visitor can't use up the app's quota.
    await checkRateLimit(getClientIp(request), "installed");

    const installationId = await getInstallationId(owner, repo);
    const installUrl = getInstallUrl(returnPath);
    if (installationId === null) {
      return Response.json({ installed: false, installUrl: installUrl });
    }

    // Part of this check, so it doesn't count against the 5-per-hour PR limit.
    if (sha) {
      const existingPr = await lookUpExistingPr(installationId, owner, repo, sha);
      if (existingPr) {
        return Response.json({ installed: true, installUrl: installUrl, existingPr: existingPr });
      }
    }
    return Response.json({ installed: true, installUrl: installUrl });
  } catch (error) {
    return handleApiError(error, "installation check");
  }
};
