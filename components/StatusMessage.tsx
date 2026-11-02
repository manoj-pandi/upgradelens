import type { ReactNode } from "react";

interface StatusMessageProps {
  title: string;
  children: ReactNode;
  actions: ReactNode;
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
