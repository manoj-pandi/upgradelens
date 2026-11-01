"use client";

// The "something went wrong" message used by the error.tsx pages.
// It's a client component because error pages run in the browser: React catches the crash there
// and shows this instead of a blank screen.
import { useEffect } from "react";
import Link from "next/link";
import StatusMessage from "./StatusMessage";

interface ErrorMessageProps {
  title: string;
  error: unknown; // what was thrown. In production, Next.js hides the details so secrets can't leak.
  retry: () => void; // asks Next.js to load the page again
}

const ErrorMessage = ({ title, error, retry }: ErrorMessageProps) => {
  // Print the error in the browser console, to help with debugging.
  useEffect(() => {
    console.error(error);
  }, [error]);

  const actions = (
    <>
      <button
        type="button"
        onClick={retry}
        className="inline-flex h-11 items-center rounded-[10px] bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
      >
        Try again
      </button>
      <Link href="/" className="flex min-h-11 items-center px-2 text-link underline-offset-2 hover:underline">
        Go to the Home page
      </Link>
    </>
  );

  return (
    <StatusMessage title={title} actions={actions}>
      This is usually a short hiccup on our side, like the database being busy. Please try again in a moment.
    </StatusMessage>
  );
};

export default ErrorMessage;
