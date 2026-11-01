"use client"; // Error pages must be client components (see components/ErrorMessage.tsx)

// Shown when a report page crashes, e.g. the database can't be reached.
// The header and footer from app/report/layout.tsx stay on screen around it.
import ErrorMessage from "@/components/ErrorMessage";

interface ReportErrorProps {
  error: unknown;
  retry: () => void;
}

const ReportError = ({ error, retry }: ReportErrorProps) => {
  return <ErrorMessage title="We couldn't load this report" error={error} retry={retry} />;
};

export default ReportError;
