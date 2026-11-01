// Four number cards at the top of the report: how many problems, of which kind, in how many files.
// Below them, a bar that shows the split between app crashes and silent bugs at a glance.
import type { ScanSummary } from "@/lib/scanRepo";

interface Card {
  label: string;
  value: number;
  hint: string; // a short explanation under the number
  accentClass: string; // color of the small bar above the label
  valueClass?: string; // color for the number (orange for crashes, blue for silent bugs)
}

// The crash / silent bug split as one horizontal bar, plus a legend under it.
const KindBreakdown = ({ removed, behavior }: { removed: number; behavior: number }) => {
  const total = removed + behavior;
  const removedPercent = Math.round((removed / total) * 100);
  const behaviorPercent = 100 - removedPercent;

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-muted">What kind of problems</p>

      {/* role="img" + aria-label: screen readers get one clear sentence instead of two empty boxes */}
      <div
        role="img"
        aria-label={`${removed} app crashes (${removedPercent}%) and ${behavior} silent bugs (${behaviorPercent}%)`}
        className="h-3 overflow-hidden rounded-full bg-subtle"
      >
        {/* origin-left + animate-grow: the bar grows in from the left once, when the page opens */}
        <div className="flex h-full origin-left gap-0.5 motion-safe:animate-grow motion-safe:[animation-delay:300ms]">
          {/* Widths depend on the data, so they go in style instead of a class */}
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
      {/* <dl> = a list of label/value pairs, which is exactly what these cards are (good for screen readers). */}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {cards.map((card, index) => (
          <div
            key={card.label}
            className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface p-5 motion-safe:animate-appear"
            // Each card starts 80ms after the one before it, so they appear one by one
            style={{ animationDelay: `${index * 80}ms` }}
          >
            <span aria-hidden="true" className={`mb-2 h-1 w-8 rounded-full ${card.accentClass}`} />
            <dt className="text-sm font-semibold text-muted">{card.label}</dt>
            <dd className={`text-3xl font-bold tracking-tight ${card.valueClass ?? ""}`}>{card.value}</dd>
            <dd className="text-sm text-muted">{card.hint}</dd>
          </div>
        ))}
      </dl>

      {/* Nothing to split when there are no findings (the page shows "No breaking changes found" instead) */}
      {summary.totalFindings > 0 && (
        <KindBreakdown removed={summary.byKind.removed} behavior={summary.byKind.behavior} />
      )}
    </div>
  );
};

export default SummaryCards;
