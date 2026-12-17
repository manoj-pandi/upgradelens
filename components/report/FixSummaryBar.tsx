"use client";

import CopyButton from "./CopyButton";
import { PrAction, PrNote } from "./PrButton";
import type { FixesLoad } from "./useFixes";
import { usePrButton } from "./usePrButton";
import { DownloadIcon, InfoIcon, SpinnerIcon } from "../Icons";

interface ReportTarget {
  owner: string;
  repo: string;
  sha: string;
  folder: string;
  reportId: string;
}

interface FixSummaryBarProps extends ReportTarget {
  load: FixesLoad;
  retry: () => void;
}

const BOX = "flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 sm:p-5";

// Builds the file in the browser from text we already have, so no extra request is needed.
const downloadPatch = (patch: string, filename: string) => {
  const blob = new Blob([patch], { type: "text/x-diff" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Free the memory a moment later; revoking right away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

interface ReadyBarProps {
  target: ReportTarget;
  patch: string;
  autoFixable: number;
  needsReview: number;
}

// Its own component, so the PR button's hook only runs when there are safe fixes to send.
const ReadyBar = ({ target, patch, autoFixable, needsReview }: ReadyBarProps) => {
  const pr = usePrButton(target);
  const filename = `upgradelens-${target.repo}-${target.sha.slice(0, 7)}.patch`;
  const command = `git apply ${filename}`;

  return (
    <div className={BOX}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-lg font-semibold">
          <span className="text-added">{autoFixable} auto-fixable</span>
          <span className="text-muted" aria-hidden="true"> · </span>
          <span className="sr-only">, </span>
          <span>{needsReview} need review</span>
        </p>
        {/* Stacked on phones, side by side from the small breakpoint up. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <PrAction state={pr.state} onOpen={pr.openPr} onRetry={pr.retry} />
          <button
            type="button"
            onClick={() => downloadPatch(patch, filename)}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <DownloadIcon />
            Download .patch
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span>Then, in your repo:</span>
        <span className="flex min-w-0 items-center overflow-hidden rounded-md border border-line bg-background">
          <code className="thin-scrollbar overflow-x-auto px-3 py-2 font-mono whitespace-nowrap text-foreground">{command}</code>
          <CopyButton text={command} label="Copy the git apply command" />
        </span>
      </div>

      {pr.state.status !== "hidden" && <PrNote state={pr.state} />}
    </div>
  );
};

const FixSummaryBar = ({ load, retry, ...target }: FixSummaryBarProps) => {
  if (load.status === "loading") {
    return (
      <div className={`${BOX} flex-row items-center text-muted`} role="status">
        <SpinnerIcon />
        Checking which fixes can be applied automatically…
      </div>
    );
  }

  if (load.status === "error") {
    return (
      <div className={`${BOX} sm:flex-row sm:items-center sm:justify-between`} role="alert">
        <p>
          <span className="font-semibold">Auto-fixes unavailable.</span> {load.message}
        </p>
        <button
          type="button"
          onClick={retry}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-[10px] border border-line px-4 font-medium hover:bg-subtle"
        >
          Try again
        </button>
      </div>
    );
  }

  const { autoFixable, needsReview } = load.data.summary;

  if (autoFixable === 0) {
    return (
      <div className={`${BOX} flex-row items-center`}>
        <InfoIcon className="shrink-0 text-muted" />
        <p>No safe auto-fixes in this report. Every finding needs a manual review.</p>
      </div>
    );
  }

  return <ReadyBar target={target} patch={load.data.patch} autoFixable={autoFixable} needsReview={needsReview} />;
};

export default FixSummaryBar;
