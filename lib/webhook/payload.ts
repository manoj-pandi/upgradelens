import { z } from "zod";

// Only the fields of a "pull_request" webhook that we use. The payload is only
// parsed AFTER its signature was verified, so we know GitHub sent it.

const repoRef = z.object({
  full_name: z.string(),
});

export const pullRequestEventSchema = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  pull_request: z.object({
    head: z.object({
      sha: z.string().regex(/^[a-f0-9]{40}$/i),
      ref: z.string(),
      repo: repoRef.nullable(), // null when the fork was deleted
    }),
    base: z.object({
      sha: z.string().regex(/^[a-f0-9]{40}$/i),
      ref: z.string(),
      repo: repoRef,
    }),
  }),
  repository: z.object({
    name: z.string(),
    owner: z.object({ login: z.string() }),
    private: z.boolean(),
    default_branch: z.string(), // we never push to this branch
  }),
  installation: z.object({ id: z.number().int().positive() }),
  sender: z.object({ login: z.string() }),
});

export type PullRequestEvent = z.infer<typeof pullRequestEventSchema>;

// New PR, new commits pushed, or a closed PR reopened. Everything else is ignored.
export const HANDLED_ACTIONS = new Set(["opened", "synchronize", "reopened"]);

// Our own bot's login, e.g. "upgradelens-scanner[bot]".
export const getBotLogin = (): string => {
  return `${process.env.GH_APP_SLUG ?? ""}[bot]`;
};

// A PR from a fork: its branch lives in someone else's repo, so we only ever comment.
export const isFromFork = (event: PullRequestEvent): boolean => {
  const head = event.pull_request.head.repo;
  return head === null || head.full_name.toLowerCase() !== event.pull_request.base.repo.full_name.toLowerCase();
};

// Why we skip an event without touching the database, or null to go on.
export const skipReason = (event: PullRequestEvent): string | null => {
  if (!HANDLED_ACTIONS.has(event.action)) return `action "${event.action}" isn't handled`;
  // Events caused by our own bot (for example our own push) must never start another run.
  if (event.sender.login.toLowerCase() === getBotLogin().toLowerCase()) return "sent by our own bot";
  return null;
};
