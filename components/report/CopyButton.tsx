"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon } from "../Icons";

interface CopyButtonProps {
  text: string;
  label: string;
}

const CopyButton = ({ text, label }: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);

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
      // Clipboard can be blocked (e.g. no HTTPS). The text is still on screen to copy by hand.
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted hover:bg-subtle hover:text-foreground"
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
        <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
      </button>
      {/* Outside the button, because the button's aria-label hides its own content from screen readers. */}
      <span aria-live="polite" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
};

export default CopyButton;
