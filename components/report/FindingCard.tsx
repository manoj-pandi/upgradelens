"use client";

import { useId, useState } from "react";
import CopyButton from "./CopyButton";
import DiffView from "./DiffView";
import KindBadge from "./KindBadge";
import type { FindingFixState } from "./useFixes";
import { ExternalLinkIcon } from "../Icons";
import { fileLink } from "@/lib/links";
import { RULE_BY_ID } from "@/lib/ruleMeta";
import type { Finding } from "@/lib/scanner";

interface FindingCardProps {
  finding: Finding;
  fixState: FindingFixState;
  owner: string;
  repo: string;
  sha: string;
}

type CodeTone = "removed" | "added";

interface CodeBlockProps {
  label: string;
  code: string;
  tone: CodeTone;
  copyLabel?: string;
}

// Light mode: a soft tinted label strip. Dark mode: no fill at all, just a thin
// coloured border and coloured label text on the dark code body.
const TONE_STYLES: Record<CodeTone, { box: string; header: string; sign: string }> = {
  removed: { box: "border-old-code-line", header: "border-old-code-line bg-old-code-bg text-old-code dark:bg-transparent", sign: "−" },
  added: { box: "border-added-line", header: "border-added-line bg-added-bg text-added dark:bg-transparent", sign: "+" },
};

const CodeBlock = ({ label, code, tone, copyLabel }: CodeBlockProps) => {
  const styles = TONE_STYLES[tone];

  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-[10px] border ${styles.box}`}>
      <div className={`flex min-h-11 items-center justify-between gap-2 border-b pl-3 ${styles.header}`}>
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
          <span aria-hidden="true" className="font-mono text-sm">{styles.sign}</span>
          {label}
        </span>
        {copyLabel && <CopyButton text={code} label={copyLabel} />}
      </div>
      <pre className="thin-scrollbar overflow-x-auto bg-background p-3 font-mono text-sm">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const FixBadge = ({ fixState }: { fixState: FindingFixState }) => {
  if (fixState.status === "fixed") {
    return (
      <span className="rounded-full border border-added-line bg-added-bg px-2.5 py-0.5 text-[13px] font-semibold text-added">
        Auto-fixable
      </span>
    );
  }
  if (fixState.status === "review") {
    return (
      <span className="rounded-full border border-review-line bg-review-bg px-2.5 py-0.5 text-[13px] font-semibold text-review">
        Needs your review
      </span>
    );
  }
  return null;
};

const FindingCard = ({ finding, fixState, owner, repo, sha }: FindingCardProps) => {
  const rule = RULE_BY_ID.get(finding.ruleId);
  const [showDiff, setShowDiff] = useState(false);
  const diffId = useId();

  // An auto-fixed finding shows the real fixed code; otherwise the scanner's suggestion.
  let fixCode = finding.fix;
  let fixLabel = "Suggested fix";
  if (fixState.status === "fixed") {
    fixCode = fixState.fix.fixedCode;
    fixLabel = "Auto-fix";
  }

  return (
    <li className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {rule && <KindBadge kind={rule.kind} />}
        <FixBadge fixState={fixState} />
        <span className="font-mono text-sm">
          <span className="font-semibold">{finding.ruleId}</span>
          {rule && <span className="text-muted"> · {rule.code}</span>}
        </span>
        <a
          href={fileLink(owner, repo, sha, finding.file, finding.line)}
          target="_blank"
          rel="noreferrer"
          className="ml-auto flex min-h-11 items-center gap-1.5 text-sm font-medium text-link underline-offset-2 hover:underline"
        >
          Line {finding.line}
          <ExternalLinkIcon />
          <span className="sr-only">(opens GitHub in a new tab)</span>
        </a>
      </div>

      <p>{finding.message}</p>

      {fixState.status === "review" && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-foreground">Not auto-fixed:</span> {fixState.reason}
        </p>
      )}

      {/* The review reason above already covers this; show it only while fixes are loading or unavailable. */}
      {finding.confidence === "medium" && fixState.status !== "review" && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-foreground">Check by hand:</span> this call isn&apos;t inside a
          route handler we recognized, so it might not be an Express object.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <CodeBlock label="Your code" code={finding.code} tone="removed" />
        {fixCode && (
          <CodeBlock label={fixLabel} code={fixCode} tone="added" copyLabel={`Copy fix for line ${finding.line}`} />
        )}
      </div>

      {finding.note && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-foreground">{finding.fix ? "Note:" : "How to fix:"}</span>{" "}
          {finding.note}
        </p>
      )}

      {fixState.status === "fixed" && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={showDiff}
            aria-controls={diffId}
            onClick={() => setShowDiff(!showDiff)}
            className="min-h-11 w-fit rounded-[10px] border border-line px-4 text-sm font-medium hover:bg-subtle"
          >
            {showDiff ? "Hide diff" : "Show diff"}
          </button>
          {showDiff && (
            <DiffView id={diffId} diff={fixState.fix.diff} label={`Diff of the auto-fix for line ${finding.line}`} />
          )}
        </div>
      )}
    </li>
  );
};

export default FindingCard;
