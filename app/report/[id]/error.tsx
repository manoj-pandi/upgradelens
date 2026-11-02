"use client";

import ErrorMessage from "@/components/ErrorMessage";

interface ReportErrorProps {
  error: unknown;
  retry: () => void;
}

const ReportError = ({ error, retry }: ReportErrorProps) => {
  return <ErrorMessage title="We couldn't load this report" error={error} retry={retry} />;
};

export default ReportError;
