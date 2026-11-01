"use client";

// The findings list with its filters. It's a client component because the filters change what's shown
// instantly in the browser, without asking the server again.
import { useState } from "react";
import FileGroup from "./FileGroup";
import ReportFilters, { type KindCountsWithAll, type KindFilter, type RuleOption } from "./ReportFilters";
import { RULE_BY_ID, RULES } from "@/lib/ruleMeta";
import type { Finding } from "@/lib/scanner";
import type { FileReport } from "@/lib/scanRepo";

interface ReportViewProps {
  files: FileReport[];
  byRule: Record<string, number>; // how many findings per rule, from the report summary
  owner: string;
  repo: string;
  sha: string;
}

// ---------- Helpers (plain functions, so the component below stays short) ----------

// Counts findings for the "All", "App crashes", and "Silent bugs" buttons.
const countByKind = (byRule: Record<string, number>): KindCountsWithAll => {
  const counts: KindCountsWithAll = { all: 0, removed: 0, behavior: 0 };

  for (const ruleId of Object.keys(byRule)) {
    const count = byRule[ruleId];
    counts.all = counts.all + count;

    const rule = RULE_BY_ID.get(ruleId);
    if (rule && rule.kind === "removed") {
      counts.removed = counts.removed + count;
    }
    if (rule && rule.kind === "behavior") {
      counts.behavior = counts.behavior + count;
    }
  }
  return counts;
};

// The choices for the rule dropdown: only rules that matched in this repo, and only of the selected kind.
// We loop over RULES (not byRule) so the order is the same as on the Home page: R1, R2, ... C3.
const getRuleOptions = (byRule: Record<string, number>, kind: KindFilter): RuleOption[] => {
  const options: RuleOption[] = [];

  for (const rule of RULES) {
    const count = byRule[rule.id];
    const hasFindings = count !== undefined && count > 0;
    const matchesKind = kind === "all" || rule.kind === kind;

    if (hasFindings && matchesKind) {
      options.push({ id: rule.id, label: rule.code, count: count });
    }
  }
  return options;
};

// True if one finding passes the kind and rule filters.
const findingMatches = (finding: Finding, kind: KindFilter, ruleId: string): boolean => {
  if (ruleId !== "all" && finding.ruleId !== ruleId) {
    return false;
  }
  if (kind === "all") {
    return true;
  }
  const rule = RULE_BY_ID.get(finding.ruleId);
  return rule !== undefined && rule.kind === kind;
};

// Applies all three filters and returns only what should be shown.
// A file disappears when its path doesn't match the search, or when none of its findings pass the filters.
const filterFiles = (files: FileReport[], kind: KindFilter, ruleId: string, search: string): FileReport[] => {
  const visibleFiles: FileReport[] = [];

  for (const file of files) {
    // 1. File name search (ignoring upper/lower case)
    if (search !== "" && !file.path.toLowerCase().includes(search)) {
      continue;
    }

    // 2. Keep only the findings that pass the kind and rule filters
    const matchingFindings = file.findings.filter((finding) => findingMatches(finding, kind, ruleId));

    // 3. Show the file only if something is left
    if (matchingFindings.length > 0) {
      visibleFiles.push({ path: file.path, findings: matchingFindings });
    }
  }
  return visibleFiles;
};

// Adds up the findings in a list of files.
const countFindings = (files: FileReport[]): number => {
  let total = 0;
  for (const file of files) {
    total = total + file.findings.length;
  }
  return total;
};

// ---------- The component ----------

const ReportView = ({ files, byRule, owner, repo, sha }: ReportViewProps) => {
  // What the user selected. These three values decide which findings are visible.
  const [kind, setKind] = useState<KindFilter>("all");
  const [ruleId, setRuleId] = useState("all");
  const [query, setQuery] = useState("");

  // Switching kind can hide the selected rule (e.g. rule C2 is selected, then the user picks "App crashes").
  // In that case, reset the rule to "all" so the user isn't stuck with an empty list.
  const changeKind = (newKind: KindFilter) => {
    setKind(newKind);
    const selectedRule = RULE_BY_ID.get(ruleId);
    if (newKind !== "all" && selectedRule && selectedRule.kind !== newKind) {
      setRuleId("all");
    }
  };

  // Puts every filter back to its starting value.
  const clearFilters = () => {
    setKind("all");
    setRuleId("all");
    setQuery("");
  };

  // Work out what to show from the current filters. This runs again on every render (every filter change).
  const search = query.trim().toLowerCase();
  const kindCounts = countByKind(byRule);
  const ruleOptions = getRuleOptions(byRule, kind);
  const visibleFiles = filterFiles(files, kind, ruleId, search);
  const visibleCount = countFindings(visibleFiles);
  const isFiltered = kind !== "all" || ruleId !== "all" || search !== "";

  let fileWord = "files";
  if (visibleFiles.length === 1) {
    fileWord = "file";
  }

  return (
    <section aria-labelledby="findings-title" className="flex flex-col gap-5">
      <h2 id="findings-title" className="text-2xl font-bold tracking-tight">Findings</h2>

      <ReportFilters
        kind={kind}
        onKindChange={changeKind}
        kindCounts={kindCounts}
        ruleId={ruleId}
        onRuleChange={setRuleId}
        ruleOptions={ruleOptions}
        query={query}
        onQueryChange={setQuery}
      />

      {/* aria-live: screen readers hear the new count after each filter change */}
      <p aria-live="polite" className="text-sm text-muted">
        Showing {visibleCount} of {kindCounts.all} findings in {visibleFiles.length} {fileWord}.
      </p>

      {visibleFiles.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-[14px] border border-line bg-surface px-6 py-10 text-center">
          <p className="font-semibold">No findings match these filters.</p>
          {isFiltered && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 rounded-[10px] border border-line px-4 font-medium hover:bg-subtle"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {visibleFiles.length > 0 && (
        <div className="flex flex-col gap-8">
          {visibleFiles.map((file) => (
            <FileGroup key={file.path} file={file} owner={owner} repo={repo} sha={sha} />
          ))}
        </div>
      )}
    </section>
  );
};

export default ReportView;
