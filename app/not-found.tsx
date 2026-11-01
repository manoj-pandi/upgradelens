// Shown for any URL that doesn't exist, e.g. /hello.
// This page renders inside the root layout, which has no header or footer, so we add them here.
import Link from "next/link";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import StatusMessage from "@/components/StatusMessage";
import { GITHUB_URL } from "@/lib/site";

const NotFound = () => {
  const homeLink = (
    <Link href="/" className="flex min-h-11 items-center text-link underline-offset-2 hover:underline">
      Go to the Home page
    </Link>
  );

  return (
    <>
      <Header githubUrl={GITHUB_URL} />
      <main id="main" className="flex-1">
        <StatusMessage title="Page not found" actions={homeLink}>
          There&apos;s nothing at this address. Check the link for typos.
        </StatusMessage>
      </main>
      <Footer />
    </>
  );
};

export default NotFound;
