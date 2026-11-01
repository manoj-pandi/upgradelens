// A centered message with a title, a short explanation, and buttons or links underneath.
// Used by the "not found" and "something went wrong" pages so they all look the same.
import type { ReactNode } from "react";

interface StatusMessageProps {
  title: string;
  children: ReactNode; // the explanation text
  actions: ReactNode; // buttons or links, e.g. "Try again" and "Scan a repo"
}

const StatusMessage = ({ title, children, actions }: StatusMessageProps) => {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="max-w-110 text-muted">{children}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>
    </div>
  );
};

export default StatusMessage;
