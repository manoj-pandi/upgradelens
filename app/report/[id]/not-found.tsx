import Link from "next/link";
import StatusMessage from "@/components/StatusMessage";

const NotFound = () => {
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
