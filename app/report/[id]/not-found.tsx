// Shown when someone opens /report/<id> and no report has that id.
// The header and footer come from app/report/layout.tsx.
import Link from "next/link";
import StatusMessage from "@/components/StatusMessage";

const NotFound = () => {
  // Link (not <a>) so Next.js navigates without a full page reload
  const homeLink = (
    <Link href="/" className="flex min-h-11 items-center text-link underline-offset-2 hover:underline">
      Scan a repo
    </Link>
  );

  return (
    <StatusMessage title="Report not found" actions={homeLink}>
      This report doesn&apos;t exist. Check the link, or scan the repo again to make a new one.
    </StatusMessage>
  );
};

export default NotFound;
