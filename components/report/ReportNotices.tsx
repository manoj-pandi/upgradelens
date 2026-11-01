// Honest small print: tells the user when the scan didn't cover everything.
// Shows nothing when every file was scanned.
import { InfoIcon } from "../Icons";
import { MAX_FILES } from "@/lib/github";
import type { SavedReport } from "@/lib/reports";
import type { SkipReason } from "@/lib/scanRepo";

// Why a file was skipped, in plain words.
const REASON_TEXT: Record<SkipReason, string> = {
  "parse-error": "couldn't be parsed (syntax error or unsupported syntax)",
  "download-error": "couldn't be downloaded from GitHub",
};

const ReportNotices = ({ report }: { report: SavedReport }) => {
  const truncated = report.truncated;
  const skipped = report.skipped;

  // Everything was scanned: nothing to tell the user.
  if (!truncated && skipped.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 text-sm text-muted">
      {truncated && (
        <p className="flex gap-2">
          <InfoIcon className="mt-0.5 shrink-0" />
          This repo has more than {MAX_FILES} code files, so only the first {MAX_FILES} were scanned.
          Scan one folder at a time to cover the rest.
        </p>
      )}

      {skipped.length > 0 && (
        // <details> is a built-in "click to expand" element: no JavaScript needed, and keyboard-friendly.
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2">
            <InfoIcon className="shrink-0" />
            {skipped.length} {skipped.length === 1 ? "file was" : "files were"} skipped. Show which
          </summary>
          <ul className="mt-2 flex flex-col gap-1 pl-6">
            {skipped.map((file) => (
              <li key={file.path}>
                <span className="font-mono break-all text-foreground">{file.path}</span> {REASON_TEXT[file.reason]}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default ReportNotices;
