import FindingCard from "./FindingCard";
import { getFixState, type FixesLoad } from "./useFixes";
import { ExternalLinkIcon, FileCodeIcon } from "../Icons";
import { fileLink } from "@/lib/links";
import type { FileReport } from "@/lib/scanRepo";

interface FileGroupProps {
  file: FileReport;
  fixes: FixesLoad;
  owner: string;
  repo: string;
  sha: string;
}

const FileGroup = ({ file, fixes, owner, repo, sha }: FileGroupProps) => {
  const count = file.findings.length;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FileCodeIcon className="text-muted" />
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
          <FindingCard
            key={`${finding.line}:${finding.column}:${finding.ruleId}`}
            finding={finding}
            fixState={getFixState(fixes, finding)}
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
