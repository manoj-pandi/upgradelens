// The frame around every /report/... page: header on top, footer at the bottom.
// Because it's a layout, it stays on screen while the report itself is still loading (see loading.tsx).
import type { ReactNode } from "react";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { GITHUB_URL } from "@/lib/site";

const ReportLayout = ({ children }: { children: ReactNode }) => {
  return (
    <>
      <Header githubUrl={GITHUB_URL} />
      {/* id="main" is where the header's "Skip to content" link jumps to */}
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
};

export default ReportLayout;
