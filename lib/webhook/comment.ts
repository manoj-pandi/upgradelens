import type { Octokit } from "octokit";
import type { FixesSummary } from "../fixes/types";
import type { SavedReport } from "../reports";
import { SITE_URL } from "../site";

// The ONE comment UpgradeLens keeps on a pull request. It is found again by this
// hidden marker AND by our bot being the author, so we never edit someone else's comment.
export const COMMENT_MARKER = "<!-- upgradelens -->";

const HEADING = "### 🔍 UpgradeLens: Express 4 → 5";

const plural = (count: number, word: string): string => {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
};

export const buildPrivateRepoComment = (): string => {
  return [COMMENT_MARKER, HEADING, "", "UpgradeLens doesn't check private repositories yet, so it skipped this pull request."].join("\n");
};

export const buildErrorComment = (sha: string, message: string): string => {
  return [COMMENT_MARKER, HEADING, "", `UpgradeLens couldn't scan commit \`${sha.slice(0, 7)}\`: ${message}`].join("\n");
};

export interface UpgradeCommentInput {
  report: SavedReport;
  fixes: FixesSummary | null; // null when the fixes couldn't be worked out
  baseRange: string;
  headRange: string;
  fromFork: boolean;
}

export const buildUpgradeComment = ({ report, fixes, baseRange, headRange, fromFork }: UpgradeCommentInput): string => {
  const { summary } = report;
  const reportUrl = `${SITE_URL}/report/${report.id}`;
  const lines = [
    COMMENT_MARKER,
    HEADING,
    "",
    `This pull request upgrades Express from \`${baseRange}\` to \`${headRange}\`. UpgradeLens scanned commit \`${report.sha.slice(0, 7)}\`.`,
    "",
  ];

  if (summary.totalFindings === 0) {
    lines.push(
      `✅ No breaking changes found in ${plural(summary.filesScanned, "file")}. Still run your tests: some changes can't be detected by reading code.`,
    );
  } else {
    lines.push(
      "| | |",
      "| --- | --- |",
      `| Breaking changes | **${summary.totalFindings}** in ${plural(summary.filesWithFindings, "file")} |`,
      `| 💥 App crashes (removed APIs) | ${summary.byKind.removed} |`,
      `| 🐛 Silent bugs (behavior changes) | ${summary.byKind.behavior} |`,
    );
    if (fixes) {
      lines.push(`| 🔧 Safe auto-fixes available | ${fixes.autoFixable} |`);
    }
  }

  lines.push("", `**[Open the full report](${reportUrl})**: every line, why it breaks, and how to fix it.`);

  if (fromFork) {
    lines.push("", "This pull request comes from a fork, so UpgradeLens only comments and never pushes to it.");
  }

  lines.push("", "<sub>This comment is updated for each new commit.</sub>");
  return lines.join("\n");
};

interface CommentTarget {
  owner: string;
  repo: string;
  prNumber: number;
  botLogin: string;
}

// Updates our comment if it exists, otherwise creates it. Never touches anyone else's comment.
export const upsertComment = async (octokit: Octokit, target: CommentTarget, body: string): Promise<void> => {
  const { owner, repo, prNumber, botLogin } = target;
  const comments = await octokit.paginate(octokit.rest.issues.listComments, {
    owner,
    repo,
    issue_number: prNumber,
    per_page: 100,
  });

  const ours = comments.find(
    (comment) =>
      (comment.body ?? "").includes(COMMENT_MARKER) && comment.user?.login.toLowerCase() === botLogin.toLowerCase(),
  );

  if (!ours) {
    await octokit.rest.issues.createComment({ owner, repo, issue_number: prNumber, body });
    return;
  }
  if (ours.body !== body) {
    await octokit.rest.issues.updateComment({ owner, repo, comment_id: ours.id, body });
  }
};
