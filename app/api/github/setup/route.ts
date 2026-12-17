import { toSafeReturnPath } from "@/lib/githubApp";

// GET /api/github/setup?installation_id=…&setup_action=…&state=…
// GitHub sends the visitor here after they install (or update) our app.
// We only use this to send them back to their report. We do NOT trust
// installation_id: whenever it matters, we ask GitHub again (getInstallationId).
export const GET = (request: Request) => {
  const params = new URL(request.url).searchParams;
  const setupAction = params.get("setup_action");

  // "install" and "update" mean the app now has access. "request" means the visitor
  // isn't an owner/admin, so they asked an admin to approve it; nothing is installed yet.
  let result = "cancelled";
  if (setupAction === "install" || setupAction === "update") {
    result = "done";
  } else if (setupAction === "request") {
    result = "requested";
  }

  const returnPath = toSafeReturnPath(params.get("state"));
  const target = new URL(returnPath, request.url);
  target.searchParams.set("install", result);
  return Response.redirect(target, 302);
};
