// The top of the report: which repo, branch, commit, and folder were scanned, and when.
import { BranchIcon, ClockIcon, CommitIcon, FolderIcon } from "../Icons";
import { commitLink, repoLink } from "@/lib/links";
import type { SavedReport } from "@/lib/reports";

// "2026-10-30T14:05:00.000Z" → "Oct 30, 2026, 2:05 PM UTC".
// We fix the time zone to UTC so the server always prints the same text, wherever it runs.
const formatDate = (isoDate: string): string => {
  const formatter = new Intl.DateTimeFormat("en", {
    dateStyle: "medium", // "Oct 30, 2026"
    timeStyle: "short", // "2:05 PM"
    timeZone: "UTC",
  });
  return formatter.format(new Date(isoDate)) + " UTC";
};

const ReportHeader = ({ report }: { report: SavedReport }) => {
  const { owner, repo, branch, sha, folder, createdAt, durationMs } = report;
  const linkStyle = "text-link underline-offset-2 hover:underline";

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold tracking-wide text-muted uppercase">Express 4 → 5 upgrade report</p>
      {/* break-all: very long repo names wrap instead of pushing the page sideways on phones */}
      <h1 className="text-3xl font-bold tracking-tight break-all sm:text-4xl">
        <a href={repoLink(owner, repo)} className="hover:underline">{owner}/{repo}</a>
      </h1>

      {/* Facts about the scan, each with a small icon */}
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        <li className="flex items-center gap-1.5">
          <BranchIcon />
          <span className="sr-only">Branch:</span>
          <span className="font-mono">{branch}</span>
        </li>
        <li className="flex items-center gap-1.5">
          <CommitIcon />
          <span className="sr-only">Commit:</span>
          {/* The first 7 characters of a commit sha are enough to identify it, like GitHub shows */}
          <a href={commitLink(owner, repo, sha)} className={`font-mono ${linkStyle}`}>{sha.slice(0, 7)}</a>
        </li>
        <li className="flex items-center gap-1.5">
          <FolderIcon />
          <span className="sr-only">Folder:</span>
          <span className="font-mono">{folder || "whole repo"}</span>
        </li>
        <li className="flex items-center gap-1.5">
          <ClockIcon />
          <span>
            Scanned {formatDate(createdAt)} in {(durationMs / 1000).toFixed(1)}s
          </span>
        </li>
      </ul>
    </div>
  );
};

export default ReportHeader;
