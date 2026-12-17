import { errorResponse, handleApiError } from "@/lib/apiErrors";
import { GITHUB_APP_NOT_CONFIGURED, getInstallUrl, getInstallationId, isGitHubAppConfigured } from "@/lib/githubApp";
import { checkRateLimit, getClientIp } from "@/lib/scanLimit";
import { installedQuerySchema } from "@/lib/validation";

// GET /api/github/installed?owner=…&repo=…&reportId=…
// → { installed: boolean, installUrl: string }
// Always asks GitHub, so the answer can't be faked from the browser.
export const GET = async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const parsed = installedQuerySchema.safeParse({
    owner: params.get("owner") ?? undefined,
    repo: params.get("repo") ?? undefined,
    reportId: params.get("reportId") ?? undefined,
  });
  if (!parsed.success) {
    return errorResponse(400, parsed.error.issues[0].message);
  }
  const { owner, repo, reportId } = parsed.data;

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
    return Response.json({ installed: installationId !== null, installUrl: getInstallUrl(returnPath) });
  } catch (error) {
    return handleApiError(error, "installation check");
  }
};
