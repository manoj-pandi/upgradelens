import type { RuleKind } from "@/lib/ruleMeta";

export type KindFilter = "all" | RuleKind;

export interface KindCountsWithAll {
  all: number;
  removed: number;
  behavior: number;
}

export interface RuleOption {
  id: string;
  label: string;
  count: number;
}

interface ReportFiltersProps {
  kind: KindFilter;
  onKindChange: (kind: KindFilter) => void;
  kindCounts: KindCountsWithAll;
  ruleId: string;
  onRuleChange: (ruleId: string) => void;
  ruleOptions: RuleOption[];
  query: string;
  onQueryChange: (query: string) => void;
}

const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "removed", label: "App crashes" },
  { value: "behavior", label: "Silent bugs" },
];

const fieldStyle =
  "h-11 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-[15px] text-foreground " +
  "focus:border-foreground focus:ring-2 focus:ring-foreground/10 focus:outline-none";

const ReportFilters = ({
  kind,
  onKindChange,
  kindCounts,
  ruleId,
  onRuleChange,
  ruleOptions,
  query,
  onQueryChange,
}: ReportFiltersProps) => {
  return (
    // Below lg: "Show" on its own row, then Rule and File side by side (stacked on phones).
    // From lg: everything on one row, as before.
    <div className="grid grid-cols-1 gap-4 rounded-[14px] border border-line bg-surface p-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
      {/* min-w-0: a fieldset is never narrower than its content unless told so. */}
      <fieldset className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
        <legend className="mb-1.5 text-sm font-semibold">Show</legend>
        {/* Phones: one row, a bit tighter, and it scrolls sideways if it still doesn't fit. */}
        <div className="thin-scrollbar flex overflow-x-auto rounded-[10px] border border-line p-0.5 sm:flex-wrap sm:overflow-visible">
          {KIND_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] font-medium whitespace-nowrap sm:gap-1.5 sm:px-3 sm:text-sm text-muted hover:text-foreground has-checked:bg-subtle has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-focus"
            >
              <input
                type="radio"
                name="kind"
                value={option.value}
                checked={kind === option.value}
                onChange={() => onKindChange(option.value)}
                className="sr-only"
              />
              {option.label}
              <span className="text-muted">({kindCounts[option.value]})</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
        <label htmlFor="rule-filter" className="text-sm font-semibold">Rule</label>
        <select id="rule-filter" value={ruleId} onChange={(e) => onRuleChange(e.target.value)} className={fieldStyle}>
          <option value="all">All rules</option>
          {ruleOptions.map((rule) => (
            <option key={rule.id} value={rule.id}>
              {rule.id} · {rule.label} ({rule.count})
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
        <label htmlFor="file-filter" className="text-sm font-semibold">File</label>
        <input
          id="file-filter"
          type="search"
          spellCheck={false}
          placeholder="Filter by path, e.g. routes/"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          className={`${fieldStyle} font-mono placeholder:font-sans placeholder:text-muted`}
        />
      </div>
    </div>
  );
};

export default ReportFilters;
