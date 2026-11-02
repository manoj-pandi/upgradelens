"use client";

import ErrorMessage from "@/components/ErrorMessage";

interface AppErrorProps {
  error: unknown;
  retry: () => void;
}

const AppError = ({ error, retry }: AppErrorProps) => {
  return (
    <main id="main" className="flex-1">
      <ErrorMessage title="Something went wrong" error={error} retry={retry} />
    </main>
  );
};

export default AppError;
