import mongoose from "mongoose";
import { findReportId, saveReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { checkScanLimit, getClientIp } from "@/lib/scanLimit";
import { resolveRepo, scanRepo } from "@/lib/scanRepo";
import { scanRequestSchema } from "@/lib/validation";

export const maxDuration = 60;

const errorResponse = (status: number, message: string) => {
  return Response.json({ error: message }, { status: status });
};

const handleScanError = (error: unknown) => {
  if (error instanceof ScanError) {
    return errorResponse(error.status, error.message);
  }

  if (error instanceof mongoose.Error.MongooseServerSelectionError) {
    console.error("Database unreachable:", error);
    return errorResponse(503, "Our database is unavailable right now. Please try again in a minute.");
  }

  console.error("Unexpected scan error:", error);
  return errorResponse(500, "Something went wrong on our side. Please try again.");
};

export const POST = async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, 'Send the repo as JSON, like { "url": "https://github.com/owner/repo" }.');
  }

  const parsed = scanRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstProblem = parsed.error.issues[0];
    return errorResponse(400, firstProblem.message);
  }
  const url = parsed.data.url;
  const folder = parsed.data.folder;

  try {
    const target = await resolveRepo(url);

    const savedId = await findReportId({
      owner: target.owner,
      repo: target.repo,
      sha: target.sha,
      folder: folder ?? "",
    });
    if (savedId) {
      return Response.json({ id: savedId, cached: true });
    }

    await checkScanLimit(getClientIp(request));

    const result = await scanRepo(target, folder);
    const newId = await saveReport(result);
    return Response.json({ id: newId, cached: false }, { status: 201 });
  } catch (error) {
    return handleScanError(error);
  }
};
