"use client";

import { useEffect, useState } from "react";
import { MIGRATION_GUIDE_URL, RULES, type RuleKind } from "@/lib/ruleMeta";
import Container from "./Container";
import usePrefersReducedMotion from "./usePrefersReducedMotion";

const RULE_MS = 2600; // how long each rule shows while cycling by itself
const TICK_MS = 50;

type Filter = "all" | RuleKind;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "removed", label: "Removed APIs" },
  { id: "behavior", label: "Behavior changes" },
];

const KIND_LOOK: Record<RuleKind, { badge: string; badgeStyle: string; dot: string }> = {
  removed: {
    badge: "Removed API · app crashes",
    badgeStyle: "border-removed-line bg-removed-bg text-removed",
    dot: "bg-orange-600 dark:bg-orange-400",
  },
  behavior: {
    badge: "Behavior change · silent bug",
    badgeStyle: "border-behavior-line bg-behavior-bg text-behavior",
    dot: "bg-blue-600 dark:bg-blue-400",
  },
};

const rulesFor = (filter: Filter) => {
  if (filter === "all") return RULES;
  return RULES.filter((rule) => rule.kind === filter);
};

const RulesList = () => {
  const reduceMotion = usePrefersReducedMotion();
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState("R7"); // res.send(status): the one in the hero
  const [isCycling, setIsCycling] = useState(true); // stops for good once someone clicks a rule
  const [elapsed, setElapsed] = useState(0);

  const visibleRules = rulesFor(filter);
  const selectedIndex = visibleRules.findIndex((rule) => rule.id === selectedId);
  const selected = visibleRules[selectedIndex];
  const isPlaying = isCycling && !reduceMotion;

  useEffect(() => {
    if (!isPlaying) return;

    const timer = setInterval(() => {
      setElapsed((time) => time + TICK_MS);
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [isPlaying]);

  if (elapsed >= RULE_MS) {
    // Time is up: show the next rule (wrapping back to the first one).
    const next = visibleRules[(selectedIndex + 1) % visibleRules.length];
    setSelectedId(next.id);
    setElapsed(0);
  }

  // A click picks the rule and stops the automatic cycling.
  const pickRule = (id: string) => {
    setSelectedId(id);
    setIsCycling(false);
    setElapsed(0);
  };

  const moveBy = (offset: number) => {
    // Adding the length first keeps the index positive when going back from the first rule.
    const index = (selectedIndex + offset + visibleRules.length) % visibleRules.length;
    pickRule(visibleRules[index].id);
  };

  const pickFilter = (nextFilter: Filter) => {
    const nextRules = rulesFor(nextFilter);
    setFilter(nextFilter);
    setElapsed(0);
    // Keep the selected rule if it is still in the list, otherwise jump to the first one.
    const stillVisible = nextRules.some((rule) => rule.id === selectedId);
    if (!stillVisible) setSelectedId(nextRules[0].id);
  };

  const look = KIND_LOOK[selected.kind];

  return (
    <section id="rules" aria-labelledby="rules-title" className="scroll-mt-4 border-t border-line">
      <Container className="flex flex-col gap-8 py-20">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="flex max-w-160 flex-col gap-2">
            <span className="font-mono text-[13px] tracking-wide text-link">WHAT IT CHECKS</span>
            <h2 id="rules-title" className="text-3xl font-bold tracking-tight sm:text-4xl">
              <span className="font-mono font-medium">{RULES.length}</span> rules from the official guide
            </h2>
            <p className="text-muted">
              Every rule comes from the{" "}
              <a href={MIGRATION_GUIDE_URL} className="text-link underline-offset-2 hover:underline">
                Express 5 migration guide
              </a>
              , including the silent changes that have no codemod.
            </p>
          </div>

          <div role="group" aria-label="Filter rules" className="inline-flex flex-wrap gap-0.5 rounded-xl bg-subtle p-1">
            {FILTERS.map((item) => {
              const isActive = item.id === filter;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickFilter(item.id)}
                  aria-pressed={isActive}
                  className={`min-h-9 rounded-[9px] px-3.5 text-sm font-medium transition-colors ${
                    isActive ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground"
                  }`}
                >
                  {item.label}{" "}
                  <span className={`font-mono ${isActive ? "text-link" : "text-muted/70"}`}>
                    {rulesFor(item.id).length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-6">
          {/* rule buttons */}
          <ul aria-label="Rules" className="grid min-w-0 flex-[1_1_420px] grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
            {visibleRules.map((rule) => {
              const isSelected = rule.id === selectedId;
              const barWidth = isSelected && isPlaying ? `${(elapsed / RULE_MS) * 100}%` : "0%";
              return (
                <li key={rule.id}>
                  <button
                    type="button"
                    onClick={() => pickRule(rule.id)}
                    aria-pressed={isSelected}
                    className={`relative flex min-h-12 w-full items-center gap-2.5 overflow-hidden rounded-[10px] border px-3 py-2.5 text-left font-mono text-[13px] transition-[background-color,border-color,color,transform] duration-200 motion-safe:hover:-translate-y-px ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-line bg-surface text-foreground hover:border-line-strong"
                    }`}
                  >
                    <span aria-hidden="true" className={`size-2 flex-none rounded-full ${KIND_LOOK[rule.kind].dot}`} />
                    <span className="truncate">{rule.code}</span>
                    <span aria-hidden="true" className="absolute bottom-0 left-0 h-0.5 bg-link" style={{ width: barWidth }} />
                  </button>
                </li>
              );
            })}
          </ul>

          {/* the selected rule; the key replays the fade-in when the rule changes */}
          <article
            key={selected.id}
            className="flex min-w-0 flex-[1_1_380px] flex-col gap-4 rounded-2xl border border-line bg-surface p-5.5 shadow-[0_16px_40px_-28px_rgba(24,24,27,0.35)] motion-safe:animate-appear"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className={`rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${look.badgeStyle}`}>
                {look.badge}
              </span>
              <span className="font-mono text-xs text-muted">
                rule {selectedIndex + 1} of {visibleRules.length}
              </span>
            </div>

            <h3 className="font-mono text-xl font-medium tracking-tight">{selected.code}</h3>

            <div className="overflow-hidden rounded-xl border border-line font-mono text-sm">
              <div className="flex gap-2.5 bg-old-code-bg px-3.5 py-3 text-old-code">
                <span aria-hidden="true">−</span>
                <span className="sr-only">Before:</span>
                <span className="min-w-0 wrap-anywhere">{selected.before}</span>
              </div>
              <div className="flex gap-2.5 border-t border-line bg-added-bg px-3.5 py-3 text-added">
                <span aria-hidden="true">+</span>
                <span className="sr-only">After:</span>
                <span className="min-w-0 wrap-anywhere">{selected.after}</span>
              </div>
            </div>

            <p className="text-[15px] text-muted">{selected.why}</p>

            <div className="flex items-center justify-between gap-3 border-t border-subtle pt-1">
              <span className="text-[13px] text-muted">
                {isPlaying ? "Showing each rule in turn" : "Click any rule to see its fix"}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => moveBy(-1)}
                  aria-label="Previous rule"
                  className="size-9 rounded-[9px] border border-line bg-surface text-muted hover:bg-subtle"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => moveBy(1)}
                  aria-label="Next rule"
                  className="size-9 rounded-[9px] border border-line bg-surface text-muted hover:bg-subtle"
                >
                  →
                </button>
              </div>
            </div>
          </article>
        </div>
      </Container>
    </section>
  );
};

export default RulesList;
