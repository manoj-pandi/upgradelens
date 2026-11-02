import type { ScanSummary } from "@/lib/scanRepo";

interface Card {
  label: string;
  value: number;
  hint: string;
  accentClass: string;
  valueClass?: string;
}

const KindBreakdown = ({ removed, behavior }: { removed: number; behavior: number }) => {
  const total = removed + behavior;
  const removedPercent = Math.round((removed / total) * 100);
  const behaviorPercent = 100 - removedPercent;

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-muted">What kind of problems</p>

      <div
        role="img"
        aria-label={`${removed} app crashes (${removedPercent}%) and ${behavior} silent bugs (${behaviorPercent}%)`}
        className="h-3 overflow-hidden rounded-full bg-subtle"
      >
        <div className="flex h-full origin-left gap-0.5 motion-safe:animate-grow motion-safe:[animation-delay:300ms]">
          <div className="h-full bg-removed" style={{ width: `${removedPercent}%` }} />
          <div className="h-full bg-behavior" style={{ width: `${behaviorPercent}%` }} />
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" aria-hidden="true">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-removed" />
          App crashes {removedPercent}%
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-behavior" />
          Silent bugs {behaviorPercent}%
        </li>
      </ul>
    </div>
  );
};

const SummaryCards = ({ summary }: { summary: ScanSummary }) => {
  const cards: Card[] = [
    { label: "Breaking changes", value: summary.totalFindings, hint: "Lines to look at before upgrading", accentClass: "bg-foreground" },
    { label: "App crashes", value: summary.byKind.removed, hint: "Removed APIs that throw errors", accentClass: "bg-removed", valueClass: "text-removed" },
    { label: "Silent bugs", value: summary.byKind.behavior, hint: "Code that runs, but behaves differently", accentClass: "bg-behavior", valueClass: "text-behavior" },
    { label: "Files affected", value: summary.filesWithFindings, hint: `Out of ${summary.filesScanned} files scanned`, accentClass: "bg-link" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {cards.map((card, index) => (
          <div
            key={card.label}
            className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface p-5 motion-safe:animate-appear"
            style={{ animationDelay: `${index * 80}ms` }}
          >
            <span aria-hidden="true" className={`mb-2 h-1 w-8 rounded-full ${card.accentClass}`} />
            <dt className="text-sm font-semibold text-muted">{card.label}</dt>
            <dd className={`text-3xl font-bold tracking-tight ${card.valueClass ?? ""}`}>{card.value}</dd>
            <dd className="text-sm text-muted">{card.hint}</dd>
          </div>
        ))}
      </dl>

      {summary.totalFindings > 0 && (
        <KindBreakdown removed={summary.byKind.removed} behavior={summary.byKind.behavior} />
      )}
    </div>
  );
};

export default SummaryCards;
