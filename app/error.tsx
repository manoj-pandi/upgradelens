"use client"; // Error pages must be client components (see components/ErrorMessage.tsx)

// Shown when any other page crashes. Report pages have their own: app/report/[id]/error.tsx.
// It renders inside the root layout, so the theme and fonts still work.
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
