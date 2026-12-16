"use client";

import { useEffect, useState } from "react";
import { getFindingKey, type FixedFinding, type FixesResponse } from "@/lib/fixes/types";
import type { Finding } from "@/lib/scanner";

export type FixesLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: FixesResponse; fixedByKey: Map<string, FixedFinding>; reasonByKey: Map<string, string> };

// What one finding card should show.
export type FindingFixState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "fixed"; fix: FixedFinding }
  | { status: "review"; reason: string };

interface FixesTarget {
  owner: string;
  repo: string;
  sha: string;
  folder: string;
}

// Lookup tables, built once, so each card finds its fix by key instead of searching.
const toReady = (data: FixesResponse): FixesLoad => {
  const fixedByKey = new Map<string, FixedFinding>();
  const reasonByKey = new Map<string, string>();
  for (const file of data.files) {
    for (const fixed of file.applied) fixedByKey.set(fixed.key, fixed);
    for (const skipped of file.skipped) reasonByKey.set(skipped.key, skipped.reason);
  }
  return { status: "ready", data: data, fixedByKey: fixedByKey, reasonByKey: reasonByKey };
};

const readError = async (response: Response): Promise<string> => {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not JSON: fall through to the general message.
  }
  return "Couldn't load the auto-fixes. Please try again.";
};

// Loads the fixes ONCE per report view. Showing or hiding a diff never asks the server again.
export const useFixes = ({ owner, repo, sha, folder }: FixesTarget) => {
  const [load, setLoad] = useState<FixesLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Cancels the request if the page goes away (and React's dev-mode double run).
    const controller = new AbortController();

    const run = async () => {
      try {
        const response = await fetch("/api/fixes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ owner, repo, commitSha: sha, folder }),
          signal: controller.signal,
        });
        if (!response.ok) {
          setLoad({ status: "error", message: await readError(response) });
          return;
        }
        setLoad(toReady((await response.json()) as FixesResponse));
      } catch {
        if (controller.signal.aborted) return;
        setLoad({ status: "error", message: "Couldn't reach the server. Check your connection and try again." });
      }
    };

    run();
    return () => controller.abort();
  }, [owner, repo, sha, folder, attempt]);

  const retry = () => {
    setLoad({ status: "loading" });
    setAttempt((count) => count + 1);
  };

  return { load, retry };
};

export const getFixState = (load: FixesLoad, finding: Finding): FindingFixState => {
  if (load.status === "loading") return { status: "loading" };
  if (load.status === "error") return { status: "unavailable" };

  const key = getFindingKey(finding);
  const fix = load.fixedByKey.get(key);
  if (fix) return { status: "fixed", fix: fix };

  const reason = load.reasonByKey.get(key) ?? "Not fixed automatically.";
  return { status: "review", reason: reason };
};
