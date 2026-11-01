// The report page: /report/<id>. A server component, so the report is read from the database on the server
// and the browser only receives the finished HTML plus the data the filters need.
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import GridBackground from "@/components/GridBackground";
import { ArrowLeftIcon, CircleCheckIcon } from "@/components/Icons";
import ReportHeader from "@/components/report/ReportHeader";
import ReportNotices from "@/components/report/ReportNotices";
import ReportView from "@/components/report/ReportView";
import SummaryCards from "@/components/report/SummaryCards";
import { getReport } from "@/lib/reports";
import { MIGRATION_GUIDE_URL, RULES } from "@/lib/ruleMeta";

// Reads a report, with Next.js caching the answer.
// A saved report never changes (same commit = same code), so it can be cached for as long as possible ("max").
// After the first visit, the report comes from Next.js's cache instead of MongoDB.
const loadReport = async (id: string) => {
  "use cache";
  cacheLife("max");
  return getReport(id);
};

// The browser tab title, e.g. "expressjs/express: 3 breaking changes".
// Shared links (Slack, X...) also show it.
export const generateMetadata = async ({ params }: PageProps<"/report/[id]">): Promise<Metadata> => {
  const { id } = await params;
  const report = await loadReport(id);
  if (!report) {
    return { title: "Report not found · UpgradeLens" };
  }

  const repoName = `${report.owner}/${report.repo}`;
  const count = report.summary.totalFindings;
  let changeWord = "changes";
  if (count === 1) {
    changeWord = "change";
  }

  return {
    title: `${repoName}: ${count} breaking ${changeWord} · UpgradeLens`,
    description: `Express 4 → 5 upgrade report for ${repoName}: every line that breaks, with the fix.`,
  };
};

// Shown instead of the findings list when the scan found nothing.
const NoFindings = ({ filesScanned }: { filesScanned: number }) => {
  let fileWord = "files";
  if (filesScanned === 1) {
    fileWord = "file";
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-[14px] border border-line bg-surface px-6 py-14 text-center">
      <CircleCheckIcon size={40} className="text-link" />
      <h2 className="text-2xl font-bold tracking-tight">No breaking changes found</h2>
      <p className="max-w-130 text-muted">
        None of the {RULES.length} rules matched in {filesScanned} {fileWord}.
        This code looks ready for Express 5. Still run your tests after upgrading: the{" "}
        <a href={MIGRATION_GUIDE_URL} className="text-link underline-offset-2 hover:underline">
          migration guide
        </a>{" "}
        lists a few changes that can&apos;t be detected by reading code.
      </p>
    </div>
  );
};

const ReportPage = async ({ params }: PageProps<"/report/[id]">) => {
  const { id } = await params;
  const report = await loadReport(id);

  // Wrong or unknown id → show app/report/[id]/not-found.tsx instead.
  // notFound() stops this function right here, like `return`, so the code below only runs when we have a report.
  if (!report) {
    notFound();
  }

  return (
    // relative isolate overflow-hidden: keeps the background decoration inside this page, behind the content
    <div className="relative isolate overflow-hidden">
      {/* Same dot grid and glow as the Home page, only behind the top of the report */}
      <GridBackground className="inset-x-0 top-0 h-112" />

      <Container className="flex flex-col gap-8 py-10 sm:py-14">
        <Link href="/" className="flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-muted hover:text-foreground">
          <ArrowLeftIcon />
          Scan another repo
        </Link>

        <ReportHeader report={report} />
        <SummaryCards summary={report.summary} />
        <ReportNotices report={report} />

        {report.summary.totalFindings === 0 ? (
          <NoFindings filesScanned={report.summary.filesScanned} />
        ) : (
          // The list with filters needs state (what's selected), so it's a client component.
          <ReportView
            files={report.files}
            byRule={report.summary.byRule}
            owner={report.owner}
            repo={report.repo}
            sha={report.sha}
          />
        )}
      </Container>
    </div>
  );
};

export default ReportPage;
