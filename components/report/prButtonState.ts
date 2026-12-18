// Every state of the "Open PR with fixes" button, and plain functions that pick
// the next state from a server answer. No React here, so tests can call them directly.

export type PrStateName = "open" | "closed" | "merged";

export interface LeftOutFile {
  path: string;
  reason: string;
}

export type PrButtonState =
  | { status: "checking" }
  | { status: "hidden" } // the GitHub App isn't set up on this server
  | { status: "notInstalled"; installUrl: string }
  | { status: "requested"; installUrl: string }
  | { status: "ready" }
  | { status: "opening" }
  | { status: "created"; number: number; url: string; leftOutFiles: LeftOutFile[] }
  | { status: "exists"; number: number; url: string; state: PrStateName }
  | { status: "error"; message: string; retry: "check" | "open" };

// What GitHub sent back after the install page: ?install=done | requested | cancelled
export type InstallReturn = "done" | "requested" | "cancelled" | null;

export const readInstallReturn = (search: string): InstallReturn => {
  const value = new URLSearchParams(search).get("install");
  if (value === "done" || value === "requested" || value === "cancelled") return value;
  return null;
};

interface ServerAnswer {
  status: number; // the HTTP status
  body: unknown; // the parsed JSON, or null
}

const readText = (body: unknown, field: string): string | null => {
  if (typeof body !== "object" || body === null) return null;
  const value = (body as Record<string, unknown>)[field];
  return typeof value === "string" ? value : null;
};

const CHECK_FAILED = "Couldn't check whether UpgradeLens is allowed on this repo.";
const OPEN_FAILED = "Couldn't open the pull request.";

// After GET /api/github/installed.
export const stateFromInstalledCheck = (answer: ServerAnswer, installReturn: InstallReturn): PrButtonState => {
  if (answer.status === 503) return { status: "hidden" };
  if (answer.status !== 200) {
    return { status: "error", message: readText(answer.body, "error") ?? CHECK_FAILED, retry: "check" };
  }

  const body = answer.body as {
    installed?: boolean;
    installUrl?: string;
    existingPr?: { number: number; url: string; state: PrStateName };
  } | null;
  if (body?.installed === true) {
    // We already opened a PR for this commit: show it straight away.
    if (body.existingPr) {
      return { status: "exists", number: body.existingPr.number, url: body.existingPr.url, state: body.existingPr.state };
    }
    return { status: "ready" };
  }

  const installUrl = body?.installUrl ?? "";
  // The visitor asked an admin to approve the app; until then it isn't installed.
  if (installReturn === "requested") return { status: "requested", installUrl: installUrl };
  return { status: "notInstalled", installUrl: installUrl };
};

// After POST /api/fix/pr.
export const stateFromPrAnswer = (answer: ServerAnswer): PrButtonState => {
  const body = answer.body as Record<string, unknown> | null;

  if ((answer.status === 200 || answer.status === 201) && body) {
    if (body.status === "created") {
      return {
        status: "created",
        number: body.number as number,
        url: body.url as string,
        leftOutFiles: (body.leftOutFiles as LeftOutFile[] | undefined) ?? [],
      };
    }
    if (body.status === "exists") {
      return { status: "exists", number: body.number as number, url: body.url as string, state: body.state as PrStateName };
    }
  }

  // Not installed (or the app was removed): show the "Allow" button again.
  const installUrl = readText(body, "installUrl");
  if (answer.status === 403 && installUrl) {
    return { status: "notInstalled", installUrl: installUrl };
  }

  return { status: "error", message: readText(body, "error") ?? OPEN_FAILED, retry: "open" };
};
