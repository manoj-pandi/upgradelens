import { BranchIcon, ClockIcon, CommitIcon, FolderIcon } from "../Icons";
import { commitLink, repoLink } from "@/lib/links";
import type { SavedReport } from "@/lib/reports";

const formatDate = (isoDate: string): string => {
  const formatter = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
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
      {/* Each part is an inline-block, so a line only breaks after the "/" (not at a "-").
          A name too long for one whole line still wraps inside it, thanks to wrap-break-word. */}
      <h1 className="text-[1.75rem]/9 font-bold tracking-tight wrap-break-word sm:text-4xl">
        <a href={repoLink(owner, repo)} className="hover:underline">
          <span className="inline-block max-w-full">{owner}/</span>
          <wbr />
          <span className="inline-block max-w-full">{repo}</span>
        </a>
      </h1>

      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        <li className="flex items-center gap-1.5">
          <BranchIcon />
          <span className="sr-only">Branch:</span>
          <span className="font-mono">{branch}</span>
        </li>
        <li className="flex items-center gap-1.5">
          <CommitIcon />
          <span className="sr-only">Commit:</span>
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
