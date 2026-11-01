// All findings in one file, under the file's path.
import FindingCard from "./FindingCard";
import { ExternalLinkIcon, FileCodeIcon } from "../Icons";
import { fileLink } from "@/lib/links";
import type { FileReport } from "@/lib/scanRepo";

interface FileGroupProps {
  file: FileReport;
  owner: string;
  repo: string;
  sha: string;
}

const FileGroup = ({ file, owner, repo, sha }: FileGroupProps) => {
  const count = file.findings.length;

  return (
    <section className="flex flex-col gap-3">
      {/* File header: path, number of findings, and a link to the whole file on GitHub */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FileCodeIcon className="text-muted" />
        {/* break-all: long paths wrap instead of overflowing on phones */}
        <h3 className="font-mono text-[15px] font-semibold break-all">{file.path}</h3>
        <span className="text-sm text-muted">
          {count} {count === 1 ? "finding" : "findings"}
        </span>
        <a
          href={fileLink(owner, repo, sha, file.path)}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-1.5 text-sm text-link underline-offset-2 hover:underline"
        >
          View file
          <ExternalLinkIcon />
          <span className="sr-only">{file.path} on GitHub (opens in a new tab)</span>
        </a>
      </div>

      <ul className="flex flex-col gap-3">
        {file.findings.map((finding) => (
          // line + column + rule is unique: one rule can't match the same spot twice
          <FindingCard
            key={`${finding.line}:${finding.column}:${finding.ruleId}`}
            finding={finding}
            owner={owner}
            repo={repo}
            sha={sha}
          />
        ))}
      </ul>
    </section>
  );
};

export default FileGroup;
