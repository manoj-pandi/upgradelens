"use client";

import { useEffect } from "react";
import Link from "next/link";
import StatusMessage from "./StatusMessage";

interface ErrorMessageProps {
  title: string;
  error: unknown;
  retry: () => void;
}

const ErrorMessage = ({ title, error, retry }: ErrorMessageProps) => {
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
