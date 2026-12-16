import { errorResponse, handleApiError, readJson } from "@/lib/apiErrors";
import { computeFixes } from "@/lib/fixes/computeFixes";
import { findReport } from "@/lib/reports";
import { checkRateLimit, getClientIp } from "@/lib/scanLimit";
import { fixRequestSchema } from "@/lib/validation";

export const maxDuration = 60;

// POST /api/fixes  { owner, repo, commitSha, folder? }
// Returns the safe auto-fixes for a report that was already scanned.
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

  try {
    await checkRateLimit(getClientIp(request), "fixes");

    // Only commits we scanned ourselves. The report tells us which files have findings;
    // the files themselves are always downloaded again from GitHub.
    const report = await findReport({ owner, repo, sha: commitSha.toLowerCase(), folder: folder ?? "" });
    if (!report) {
      return errorResponse(404, "This commit hasn't been scanned yet. Scan the repo first.");
    }

    const computed = await computeFixes(report);
    return Response.json(computed.response);
  } catch (error) {
    return handleApiError(error, "fixes");
  }
};
