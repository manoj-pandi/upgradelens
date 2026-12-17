"use client";

import { useState } from "react";
import FileGroup from "./FileGroup";
import FixSummaryBar from "./FixSummaryBar";
import ReportFilters, { type KindCountsWithAll, type KindFilter, type RuleOption } from "./ReportFilters";
import { useFixes } from "./useFixes";
import { RULE_BY_ID, RULES } from "@/lib/ruleMeta";
import type { Finding } from "@/lib/scanner";
import type { FileReport } from "@/lib/scanRepo";

interface ReportViewProps {
  files: FileReport[];
  byRule: Record<string, number>;
  owner: string;
  repo: string;
  sha: string;
  folder: string;
  reportId: string;
}

// ---------- Helpers (plain functions, so the component below stays short) ----------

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

const filterFiles = (files: FileReport[], kind: KindFilter, ruleId: string, search: string): FileReport[] => {
  const visibleFiles: FileReport[] = [];

  for (const file of files) {
    if (search !== "" && !file.path.toLowerCase().includes(search)) {
      continue;
    }

    const matchingFindings = file.findings.filter((finding) => findingMatches(finding, kind, ruleId));

    if (matchingFindings.length > 0) {
      visibleFiles.push({ path: file.path, findings: matchingFindings });
    }
  }
  return visibleFiles;
};

const countFindings = (files: FileReport[]): number => {
  let total = 0;
  for (const file of files) {
    total = total + file.findings.length;
  }
  return total;
};

// ---------- The component ----------

const ReportView = ({ files, byRule, owner, repo, sha, folder, reportId }: ReportViewProps) => {
  // One request per report view; every card reads from this result.
  const { load: fixes, retry: retryFixes } = useFixes({ owner, repo, sha, folder });
  const [kind, setKind] = useState<KindFilter>("all");
  const [ruleId, setRuleId] = useState("all");
  const [query, setQuery] = useState("");

  const changeKind = (newKind: KindFilter) => {
    setKind(newKind);
    const selectedRule = RULE_BY_ID.get(ruleId);
    if (newKind !== "all" && selectedRule && selectedRule.kind !== newKind) {
      setRuleId("all");
    }
  };

  const clearFilters = () => {
    setKind("all");
    setRuleId("all");
    setQuery("");
  };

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

      <FixSummaryBar
        load={fixes}
        retry={retryFixes}
        owner={owner}
        repo={repo}
        sha={sha}
        folder={folder}
        reportId={reportId}
      />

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
            <FileGroup key={file.path} file={file} fixes={fixes} owner={owner} repo={repo} sha={sha} />
          ))}
        </div>
      )}
    </section>
  );
};

export default ReportView;
