// The filter bar above the findings: kind (all / crashes / silent bugs), one rule, and a file name search.
// It doesn't keep any state itself: ReportView owns the values and passes them in ("controlled" inputs).
import type { RuleKind } from "@/lib/ruleMeta";

// Which kind of finding to show: everything, only app crashes ("removed"), or only silent bugs ("behavior").
export type KindFilter = "all" | RuleKind;

// The number shown next to each kind button.
export interface KindCountsWithAll {
  all: number;
  removed: number;
  behavior: number;
}

// One choice in the rule dropdown, e.g. { id: "R7", label: "res.send(status)", count: 3 }.
export interface RuleOption {
  id: string;
  label: string;
  count: number;
}

interface ReportFiltersProps {
  kind: KindFilter;
  onKindChange: (kind: KindFilter) => void;
  kindCounts: KindCountsWithAll;
  ruleId: string; // "all" or a rule id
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
    <div className="flex flex-wrap items-end gap-4 rounded-[14px] border border-line bg-surface p-4">
      {/* Kind: real radio buttons (hidden) inside labels that look like buttons, like the theme switch */}
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">Show</legend>
        <div className="flex flex-wrap rounded-[10px] border border-line p-0.5">
          {KIND_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted hover:text-foreground has-checked:bg-subtle has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-focus"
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

      {/* Rule: only rules that actually matched in this repo are listed */}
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

      {/* File search: matches any part of the path, e.g. "routes" or "user.js" */}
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
