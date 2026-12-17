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

const loadReport = async (id: string) => {
  "use cache";
  cacheLife("max");
  return getReport(id);
};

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
    description: `Every line that breaks in Express 5 for ${repoName}, with safe auto-fixes and a .patch download.`,
  };
};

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

  if (!report) {
    notFound();
  }

  return (
    <div className="relative isolate overflow-hidden">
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
          <ReportView
            files={report.files}
            byRule={report.summary.byRule}
            owner={report.owner}
            repo={report.repo}
            sha={report.sha}
            folder={report.folder}
            reportId={report.id}
          />
        )}
      </Container>
    </div>
  );
};

export default ReportPage;
