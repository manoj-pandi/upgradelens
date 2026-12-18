import { toWholePercents } from "@/lib/percentages";
import type { ScanSummary } from "@/lib/scanRepo";

interface Card {
  label: string;
  value: number;
  hint: string;
  accentClass: string;
  valueClass?: string;
}

const KindBreakdown = ({ removed, behavior }: { removed: number; behavior: number }) => {
  // Whole numbers that always add up to 100%.
  const [removedPercent, behaviorPercent] = toWholePercents([removed, behavior]);

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-muted">What kind of problems</p>

      <div
        role="img"
        aria-label={`${removed} app crashes (${removedPercent}%) and ${behavior} silent bugs (${behaviorPercent}%)`}
        className="h-3"
      >
        {/* Each segment has its own rounded ends; the 2px gap shows the card behind it. */}
        <div className="flex h-full origin-left gap-0.5 motion-safe:animate-grow motion-safe:[animation-delay:300ms]">
          {removed > 0 && <div className="h-full rounded-full bg-removed-fill" style={{ width: `${removedPercent}%` }} />}
          {behavior > 0 && <div className="h-full rounded-full bg-behavior-fill" style={{ width: `${behaviorPercent}%` }} />}
        </div>
      </div>

      {/* Each item is one unit (dot, label, count, %) and never splits. A gap separates them, so nothing dangles when they wrap. */}
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm" aria-hidden="true">
        <li className="flex items-center gap-2 whitespace-nowrap">
          <span className="size-2.5 rounded-full bg-removed-fill" />
          App crashes <span className="font-semibold">{removed}</span>
          <span className="text-xs text-muted">{removedPercent}%</span>
        </li>
        <li className="flex items-center gap-2 whitespace-nowrap">
          <span className="size-2.5 rounded-full bg-behavior-fill" />
          Silent bugs <span className="font-semibold">{behavior}</span>
          <span className="text-xs text-muted">{behaviorPercent}%</span>
        </li>
      </ul>
    </div>
  );
};

const SummaryCards = ({ summary }: { summary: ScanSummary }) => {
  const cards: Card[] = [
    { label: "Breaking changes", value: summary.totalFindings, hint: "Lines to look at before upgrading", accentClass: "bg-foreground" },
    { label: "App crashes", value: summary.byKind.removed, hint: "Removed APIs that throw errors", accentClass: "bg-removed-fill", valueClass: "text-removed" },
    { label: "Silent bugs", value: summary.byKind.behavior, hint: "Code that runs, but behaves differently", accentClass: "bg-behavior-fill", valueClass: "text-behavior" },
    { label: "Files affected", value: summary.filesWithFindings, hint: `Out of ${summary.filesScanned} files scanned`, accentClass: "bg-link" },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* 2 × 2 on phones and tablets, 4 in a row from lg. */}
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {cards.map((card, index) => (
          <div
            key={card.label}
            className="flex min-w-0 flex-col gap-1 rounded-[14px] border border-line bg-surface p-4 motion-safe:animate-appear sm:p-5"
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
