"use client";

import { useEffect, useRef, useState } from "react";
import {
  readInstallReturn,
  stateFromInstalledCheck,
  stateFromPrAnswer,
  type InstallReturn,
  type PrButtonState,
} from "./prButtonState";

interface PrTarget {
  owner: string;
  repo: string;
  sha: string;
  folder: string;
  reportId: string;
}

const readBody = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

// GitHub can take a moment to register a new install, so after "?install=done"
// we check once more if the first answer still says "not installed".
const RECHECK_DELAY_MS = 2000;

export const usePrButton = ({ owner, repo, sha, folder, reportId }: PrTarget) => {
  const [state, setState] = useState<PrButtonState>({ status: "checking" });
  const [checkCount, setCheckCount] = useState(0);
  // Read once. A ref survives React running the effect twice in development.
  const installReturnRef = useRef<InstallReturn | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    if (installReturnRef.current === undefined) {
      installReturnRef.current = readInstallReturn(window.location.search);
      // Remove ?install=… from the address bar, so a refresh doesn't show the message again.
      if (installReturnRef.current) {
        const url = new URL(window.location.href);
        url.searchParams.delete("install");
        window.history.replaceState(null, "", url);
      }
    }
    const installReturn = installReturnRef.current;

    const check = async () => {
      const params = new URLSearchParams({ owner, repo, reportId, sha });
      const response = await fetch(`/api/github/installed?${params}`, { signal: controller.signal });
      return stateFromInstalledCheck({ status: response.status, body: await readBody(response) }, installReturn);
    };

    const run = async () => {
      try {
        let next = await check();
        if (installReturn === "done" && next.status === "notInstalled") {
          await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
          next = await check();
        }
        if (controller.signal.aborted) return;
        setState(next);
      } catch {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: OFFLINE, retry: "check" });
      }
    };

    run();
    return () => controller.abort();
  }, [owner, repo, reportId, sha, checkCount]);

  const openPr = async () => {
    setState({ status: "opening" });
    try {
      const response = await fetch("/api/fix/pr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, commitSha: sha, folder }),
      });
      setState(stateFromPrAnswer({ status: response.status, body: await readBody(response) }));
    } catch {
      setState({ status: "error", message: OFFLINE, retry: "open" });
    }
  };

  // "Try again" repeats whatever failed: the access check, or opening the PR.
  const retry = () => {
    if (state.status === "error" && state.retry === "open") {
      openPr();
      return;
    }
    setState({ status: "checking" });
    setCheckCount((count) => count + 1);
  };

  return { state, openPr, retry };
};
