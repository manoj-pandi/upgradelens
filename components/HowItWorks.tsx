"use client";

import { useEffect, useState } from "react";
import Container from "./Container";
import HowItWorksDemo from "./HowItWorksDemo";
import usePrefersReducedMotion from "./usePrefersReducedMotion";

const STEP_MS = 5200; // how long each step stays on screen
const TICK_MS = 50; // how often the progress bar moves

const STEPS = [
  {
    title: "Paste a repo",
    text: "UpgradeLens downloads the JavaScript and TypeScript files at the latest commit. node_modules and build folders like dist/ are skipped.",
  },
  {
    title: "Every file becomes a syntax tree",
    text: "Rules match real function calls, not text, so comments, strings, and look-alike code don't trigger false alarms.",
  },
  {
    title: "Get a fix list you can share",
    text: "Each finding shows the file, the line, the old code and why it breaks. Safe ones get an automatic fix you can review as a diff, download as a .patch, or open as a pull request.",
  },
];

const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 5v14l12-7z" />
  </svg>
);

const PauseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);

const HowItWorks = () => {
  const reduceMotion = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);

  const isPlaying = !paused && !reduceMotion;

  // While playing, move the clock forward. When a step's time is up, go to the next step.
  useEffect(() => {
    if (!isPlaying) return;

    const timer = setInterval(() => {
      setElapsed((time) => time + TICK_MS);
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [isPlaying]);

  if (elapsed >= STEP_MS) {
    // Adjusting state during render is React's recommended way to react to
    // a state change without an extra effect. It runs once, then elapsed is 0 again.
    setStep((step + 1) % STEPS.length);
    setElapsed(0);
  }

  const goToStep = (index: number) => {
    setStep(index);
    setElapsed(0);
  };

  // 0 → 1: how far we are inside the current step.
  // With reduced motion we skip the animation and show each step's finished state.
  const progress = reduceMotion ? 1 : Math.min(1, elapsed / STEP_MS);

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-4 border-t border-line bg-surface">
      <Container className="flex flex-col gap-9 py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="font-mono text-[13px] tracking-wide text-link">HOW IT WORKS</span>
            <h2 id="how-title" className="text-3xl font-bold tracking-tight sm:text-4xl">
              From repo link to fix list in three steps
            </h2>
          </div>

          {!reduceMotion && (
            <button
              type="button"
              onClick={() => setPaused(!paused)}
              aria-pressed={paused}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted hover:bg-subtle"
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? "Play" : "Pause"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-stretch gap-7">
          <ol aria-label="Steps" className="flex min-w-0 flex-[1_1_340px] flex-col gap-3">
            {STEPS.map((item, i) => {
              const isCurrent = i === step;

              let barWidth = "0%";
              if (i < step) barWidth = "100%";
              if (isCurrent) barWidth = `${progress * 100}%`;

              return (
                <li key={item.title}>
                  <button
                    type="button"
                    onClick={() => goToStep(i)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`relative flex w-full items-start gap-3.5 overflow-hidden rounded-[14px] border px-5 py-4.5 text-left transition-[background-color,border-color,box-shadow] duration-300 ${
                      isCurrent
                        ? "border-behavior-line bg-surface shadow-[0_12px_28px_-20px_rgba(29,78,216,0.5)]"
                        : "border-line bg-background hover:bg-subtle"
                    }`}
                  >
                    <span
                      className={`inline-flex size-8 flex-none items-center justify-center rounded-[9px] font-mono text-[13px] font-medium transition-colors duration-300 ${
                        isCurrent ? "bg-link text-primary-foreground" : "bg-subtle text-muted"
                      }`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-lg font-semibold ${isCurrent ? "text-foreground" : "text-muted"}`}>
                        {item.title}
                      </span>
                      <span className="mt-1.5 block text-[15px] leading-relaxed text-muted">{item.text}</span>
                    </span>

                    {/* progress bar along the bottom edge */}
                    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px]">
                      <span
                        className="block h-full bg-link transition-[width] duration-100 ease-linear"
                        style={{ width: barWidth }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <HowItWorksDemo step={step} progress={progress} />
        </div>

        <p className="text-[15px] leading-relaxed text-muted">
          Installed the GitHub App? Pull requests that upgrade Express are checked automatically.
        </p>
      </Container>
    </section>
  );
};

export default HowItWorks;
