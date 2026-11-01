// One problem in the code: which rule, which line, the old code, the fix, and why it breaks.
import CopyButton from "./CopyButton";
import KindBadge from "./KindBadge";
import { ExternalLinkIcon } from "../Icons";
import { fileLink } from "@/lib/links";
import { RULE_BY_ID } from "@/lib/ruleMeta";
import type { Finding } from "@/lib/scanner";

interface FindingCardProps {
  finding: Finding;
  owner: string;
  repo: string;
  sha: string;
}

// "removed" = the old code (orange, "−"), "added" = the fix (green, "+"), like a diff on GitHub.
type CodeTone = "removed" | "added";

interface CodeBlockProps {
  label: string;
  code: string;
  tone: CodeTone;
  copyLabel?: string; // when set, shows a Copy button with this screen-reader label
}

const TONE_STYLES: Record<CodeTone, { box: string; header: string; sign: string }> = {
  removed: { box: "border-removed-line", header: "border-removed-line bg-removed-bg text-removed", sign: "−" },
  added: { box: "border-added-line", header: "border-added-line bg-added-bg text-added", sign: "+" },
};

// A labelled box of code. Long lines scroll sideways inside the box instead of stretching the page.
const CodeBlock = ({ label, code, tone, copyLabel }: CodeBlockProps) => {
  const styles = TONE_STYLES[tone];

  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-[10px] border ${styles.box}`}>
      <div className={`flex min-h-11 items-center justify-between gap-2 border-b pl-3 ${styles.header}`}>
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
          {/* The sign is decoration; the label already says what this box is */}
          <span aria-hidden="true" className="font-mono text-sm">{styles.sign}</span>
          {label}
        </span>
        {copyLabel && <CopyButton text={code} label={copyLabel} />}
      </div>
      <pre className="overflow-x-auto bg-background p-3 font-mono text-sm">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const FindingCard = ({ finding, owner, repo, sha }: FindingCardProps) => {
  const rule = RULE_BY_ID.get(finding.ruleId);

  return (
    <li className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 sm:p-5">
      {/* Top row: kind, rule, and a link to the exact line on GitHub */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {rule && <KindBadge kind={rule.kind} />}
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

      {/* "medium" = the object looks like Express's req/res, but we couldn't prove it */}
      {finding.confidence === "medium" && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-foreground">Check by hand:</span> this call isn&apos;t inside a
          route handler we recognized, so it might not be an Express object.
        </p>
      )}

      {/* Old code and fix side by side on wide screens, stacked on phones */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <CodeBlock label="Your code" code={finding.code} tone="removed" />
        <CodeBlock label="Fix" code={finding.fix} tone="added" copyLabel={`Copy fix for line ${finding.line}`} />
      </div>
    </li>
  );
};

export default FindingCard;
