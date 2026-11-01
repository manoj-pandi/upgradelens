// POST /api/scan: the endpoint the Scan form calls.
// Body: { url: "https://github.com/owner/repo", folder?: "src/" }
// Answer: { id } of the report (new or saved), or { error } with a message that's safe to show the user.
import mongoose from "mongoose";
import { findReportId, saveReport } from "@/lib/reports";
import { ScanError } from "@/lib/scanError";
import { resolveRepo, scanRepo } from "@/lib/scanRepo";
import { scanRequestSchema } from "@/lib/validation";

// A big repo (400 files) can take a while to download. Allow up to 60 seconds before the host stops us.
export const maxDuration = 60;

// Sends an error answer in the shape the Scan form expects: { error: "..." }.
const errorResponse = (status: number, message: string) => {
  return Response.json({ error: message }, { status: status });
};

// Picks the right answer for an error that happened during the scan.
const handleScanError = (error: unknown) => {
  // A ScanError already has a friendly message and the right status (404, 422, 429, 502).
  if (error instanceof ScanError) {
    return errorResponse(error.status, error.message);
  }

  // MongoDB couldn't be reached (wrong MONGODB_URI, IP not allowed in Atlas, cluster paused...).
  // 503 = "service unavailable": not the user's fault, and worth trying again later.
  if (error instanceof mongoose.Error.MongooseServerSelectionError) {
    console.error("Database unreachable:", error);
    return errorResponse(503, "Our database is unavailable right now. Please try again in a minute.");
  }

  // Anything else is a bug on our side. Log the details for us, but never send them to the browser:
  // error messages can contain internal paths or connection strings.
  console.error("Unexpected scan error:", error);
  return errorResponse(500, "Something went wrong on our side. Please try again.");
};

export const POST = async (request: Request) => {
  // 1. Read the body. A body that isn't JSON at all is the caller's mistake (400 = "bad request").
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, 'Send the repo as JSON, like { "url": "https://github.com/owner/repo" }.');
  }

  // 2. Check it with the SAME schema the form uses, so the browser and the server never disagree.
  //    Never trust the browser's check alone: anyone can call this API directly.
  const parsed = scanRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstProblem = parsed.error.issues[0];
    return errorResponse(400, firstProblem.message);
  }
  const url = parsed.data.url;
  const folder = parsed.data.folder; // undefined = whole repo, or like "src/"

  try {
    // 3. Find the exact commit we'd scan.
    const target = await resolveRepo(url);

    // 4. Already scanned this commit + folder? Return the saved report instantly; no downloads needed.
    const savedId = await findReportId({
      owner: target.owner,
      repo: target.repo,
      sha: target.sha,
      folder: folder ?? "",
    });
    if (savedId) {
      return Response.json({ id: savedId, cached: true });
    }

    // 5. New commit: scan it, save it, and return the new id (201 = "created").
    const result = await scanRepo(target, folder);
    const newId = await saveReport(result);
    return Response.json({ id: newId, cached: false }, { status: 201 });
  } catch (error) {
    return handleScanError(error);
  }
};
