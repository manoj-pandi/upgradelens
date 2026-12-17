"use client";

import type { ReactNode } from "react";
import type { PrButtonState } from "./prButtonState";
import { ExternalLinkIcon, GitHubIcon, PullRequestIcon, SpinnerIcon } from "../Icons";

// Same look as the other secondary buttons on the report page.
const SECONDARY =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-line bg-surface px-4 font-medium hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:bg-surface";

const NewTabNote = () => <span className="sr-only"> (opens in a new tab)</span>;

interface PrActionProps {
  state: PrButtonState;
  onOpen: () => void;
  onRetry: () => void;
}

// The button (or link) itself. Sits next to "Download .patch".
export const PrAction = ({ state, onOpen, onRetry }: PrActionProps) => {
  if (state.status === "hidden") return null;

  if (state.status === "checking" || state.status === "opening") {
    return (
      <button type="button" disabled className={SECONDARY}>
        <SpinnerIcon />
        {state.status === "checking" ? "Checking access…" : "Opening PR…"}
      </button>
    );
  }

  if (state.status === "notInstalled" || state.status === "requested") {
    // Same tab: GitHub sends the visitor back to this report when they're done.
    return (
      <a href={state.installUrl} className={SECONDARY}>
        <GitHubIcon />
        Allow UpgradeLens on this repo
      </a>
    );
  }

  if (state.status === "ready") {
    return (
      <button type="button" onClick={onOpen} className={SECONDARY}>
        <PullRequestIcon />
        Open PR with fixes
      </button>
    );
  }

  if (state.status === "created" || state.status === "exists") {
    let label = `PR #${state.number} opened`;
    if (state.status === "exists") label = `PR #${state.number} already exists (${state.state})`;
    return (
      <a href={state.url} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
        <PullRequestIcon className="text-added" />
        {label}
        <ExternalLinkIcon />
        <NewTabNote />
      </a>
    );
  }

  return (
    <button type="button" onClick={onRetry} className={SECONDARY}>
      Try again
    </button>
  );
};

// The short text at the bottom of the bar. Read out by screen readers when it changes.
// When it has nothing to say it stays in the page (so announcements still work), and
// the negative margin cancels the empty space it would leave.
export const PrNote = ({ state }: { state: PrButtonState }) => {
  let content: ReactNode = null;

  if (state.status === "ready") {
    content = <p>Opens a pull request on a new branch. You review it and decide whether to merge.</p>;
  }
  if (state.status === "notInstalled") {
    content = <p>Only the repo owner or an admin can allow this.</p>;
  }
  if (state.status === "requested") {
    content = <p className="text-foreground">Request sent. An admin needs to approve it.</p>;
  }
  if (state.status === "error") {
    content = (
      <p className="text-foreground">
        <span className="font-semibold">
          {state.retry === "open" ? "Couldn't open the PR." : "Couldn't check access."}
        </span>{" "}
        {state.message}
      </p>
    );
  }
  if (state.status === "created" && state.leftOutFiles.length > 0) {
    content = (
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-foreground">Not included in the PR:</p>
        <ul className="flex flex-col gap-1">
          {state.leftOutFiles.map((file) => (
            <li key={file.path} className="break-words">
              <code className="font-mono text-foreground">{file.path}</code>: {file.reason}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div aria-live="polite" className="text-sm text-muted empty:-mt-3">
      {content}
    </div>
  );
};
