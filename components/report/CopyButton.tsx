"use client";

// A "Copy" button that puts text on the clipboard and briefly says "Copied".
// It needs the browser's clipboard, so it's a client component.
import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon } from "../Icons";

interface CopyButtonProps {
  text: string; // what gets copied
  label: string; // what screen readers hear, e.g. "Copy fix"
}

const CopyButton = ({ text, label }: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);

  // After showing "Copied" for 2 seconds, switch back to "Copy".
  // The cleanup stops the timer if the button disappears first (e.g. the user changed a filter).
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // The browser blocked clipboard access (e.g. a non-https page). Nothing useful to do; the text is still selectable.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted hover:bg-subtle hover:text-foreground"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {/* aria-live: screen readers announce "Copied" when it appears */}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
};

export default CopyButton;
