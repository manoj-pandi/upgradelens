import type { ReactNode } from "react";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { GITHUB_URL } from "@/lib/site";

const ReportLayout = ({ children }: { children: ReactNode }) => {
  return (
    <>
      <Header githubUrl={GITHUB_URL} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
};

export default ReportLayout;
