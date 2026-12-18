import { verify } from "@octokit/webhooks-methods";
import { after } from "next/server";
import { errorResponse } from "@/lib/apiErrors";
import { isGitHubAppConfigured } from "@/lib/githubApp";
import { handlePullRequest } from "@/lib/webhook/handlePullRequest";
import { pullRequestEventSchema, skipReason } from "@/lib/webhook/payload";
import {
  claimDelivery,
  claimRun,
  countRecentRuns,
  isOurCommit,
  RUNS_PER_INSTALLATION_PER_HOUR,
} from "@/lib/webhook/records";

// The scan and comment run in after(), once GitHub already has its answer.
export const maxDuration = 60;

const ok = (status: number, result: string) => Response.json({ result: result }, { status: status });

// True only when the body was signed with our secret, so GitHub really sent it.
// Checked on the RAW text: re-serialized JSON would not match the signature.
const hasValidSignature = async (secret: string, body: string, signature: string | null): Promise<boolean> => {
  if (!signature) return false;
  try {
    return await verify(secret, body, signature);
  } catch {
    return false; // a malformed signature header
  }
};

// POST /api/github/webhook: events GitHub sends to our GitHub App.
export const POST = async (request: Request) => {
  const secret = process.env.GH_WEBHOOK_SECRET;
  if (!secret || !isGitHubAppConfigured()) {
    return errorResponse(503, "Webhooks aren't set up on this server.");
  }

  // 1. Signature first. If it's wrong, stop here and do nothing else.
  const body = await request.text();
  if (!(await hasValidSignature(secret, body, request.headers.get("x-hub-signature-256")))) {
    return errorResponse(401, "Invalid signature.");
  }

  const eventName = request.headers.get("x-github-event");
  const deliveryId = request.headers.get("x-github-delivery");
  if (eventName === "ping") return ok(200, "pong");
  if (eventName !== "pull_request") return ok(202, "ignored: not a pull_request event");
  if (!deliveryId) return errorResponse(400, "Missing X-GitHub-Delivery header.");

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return errorResponse(400, "The body isn't valid JSON.");
  }
  const parsed = pullRequestEventSchema.safeParse(json);
  if (!parsed.success) return ok(202, "ignored: not a pull request event we understand");
  const event = parsed.data;

  // 2. Cheap checks that need no database: the action, and events from our own bot.
  const reason = skipReason(event);
  if (reason) return ok(202, `ignored: ${reason}`);

  const headSha = event.pull_request.head.sha.toLowerCase();
  try {
    // 3. Each delivery once. A redelivery from GitHub stops here.
    if (!(await claimDelivery(deliveryId))) return ok(200, "duplicate delivery");

    // 4. A commit we pushed ourselves must never start another run (no loops).
    if (await isOurCommit(headSha)) return ok(202, "ignored: our own commit");

    // 5. At most 20 runs per installation per hour.
    if ((await countRecentRuns(event.installation.id)) >= RUNS_PER_INSTALLATION_PER_HOUR) {
      console.warn(`Webhook: installation ${event.installation.id} hit the hourly limit.`);
      return ok(202, "ignored: hourly limit reached");
    }

    // 6. Each PR commit once, even when several events arrive for it.
    const claimed = await claimRun({
      installationId: event.installation.id,
      owner: event.repository.owner.login,
      repo: event.repository.name,
      prNumber: event.number,
      headSha: headSha,
    });
    if (!claimed) return ok(200, "already handled");
  } catch (error) {
    console.error("Webhook: database error:", error instanceof Error ? error.message : error);
    return errorResponse(503, "Database unavailable.");
  }

  // 7. The slow part runs after the response. Only short messages are logged: no tokens, no file contents.
  after(async () => {
    try {
      const outcome = await handlePullRequest(event);
      console.log(`Webhook: PR #${event.number} in ${event.repository.owner.login}/${event.repository.name}: ${outcome}`);
    } catch (error) {
      console.error(`Webhook: PR #${event.number} failed:`, error instanceof Error ? error.message : error);
    }
  });

  return ok(202, "accepted");
};
