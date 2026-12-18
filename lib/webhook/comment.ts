import type { Octokit } from "octokit";
import { addItems, collectItems, REVIEW_INTRO } from "../fixes/prContent";
import type { FixesResponse } from "../fixes/types";
import type { SavedReport } from "../reports";
import { SITE_URL } from "../site";
import type { PushResult } from "./pushFixes";
import { CONFIG_PATH } from "./repoConfig";

// The ONE comment UpgradeLens keeps on a pull request. It is found again by this
// hidden marker AND by our bot being the author, so we never edit someone else's comment.
export const COMMENT_MARKER = "<!-- upgradelens -->";

const HEADING = "### 🔍 UpgradeLens: Express 4 → 5";

// GitHub refuses comments over 65,536 characters. The review list stops well before that.
const MAX_COMMENT_LENGTH = 60000;

const plural = (count: number, word: string): string => {
  if (count === 1) return `${count} ${word}`;
  // "fix" → "fixes", "file" → "files"
  const ending = /[sx]$/.test(word) ? "es" : "s";
  return `${count} ${word}${ending}`;
};

export const buildPrivateRepoComment = (): string => {
  return [COMMENT_MARKER, HEADING, "", "UpgradeLens doesn't check private repositories yet, so it skipped this pull request."].join("\n");
};

export const buildErrorComment = (sha: string, message: string): string => {
  return [COMMENT_MARKER, HEADING, "", `UpgradeLens couldn't scan commit \`${sha.slice(0, 7)}\`: ${message}`].join("\n");
};

export interface UpgradeCommentInput {
  report: SavedReport;
  fixes: FixesResponse | null; // null when the fixes couldn't be worked out
  push: PushResult | null; // null when nothing was tried (fork, no safe fixes…)
  configNote: string | null; // a problem with .github/upgradelens.yml, if any
  baseRange: string;
  headRange: string;
  fromFork: boolean;
}

const commitLink = (report: SavedReport, sha: string): string => {
  return `[\`${sha.slice(0, 7)}\`](https://github.com/${report.owner}/${report.repo}/commit/${sha})`;
};

// What happened to the safe fixes, plus (after a push) the lines the owner must still check.
const pushSection = (report: SavedReport, fixes: FixesResponse, push: PushResult): string[] => {
  if (push.status === "off") {
    let what = "fixes";
    if (push.safeFixCount > 0) what = `its ${plural(push.safeFixCount, "safe fix")}`;
    return [
      `ℹ️ Auto-fixes are turned off for this repo (\`autofix: false\` in \`${CONFIG_PATH}\`), so UpgradeLens only comments and didn't push ${what}. To turn them on, set \`autofix: true\` or delete that line.`,
    ];
  }
  if (push.status === "moved") {
    return [
      `⏸️ This branch got a new commit while UpgradeLens was working, so it didn't push its ${plural(push.safeFixCount, "safe fix")}. The newer commit is checked on its own.`,
    ];
  }
  if (push.status === "skipped") {
    return [`ℹ️ UpgradeLens didn't push its ${plural(push.safeFixCount, "safe fix")}. ${push.reason}`];
  }

  const lines = [
    `✅ Pushed 1 commit with ${plural(push.fixedCount, "fix")} (${commitLink(report, push.commitSha)}). Pull this branch before you push to it again.`,
  ];
  const { reviewItems } = collectItems({
    report: report,
    fixes: fixes,
    committedPaths: push.committedPaths,
    leftOutFiles: push.leftOutFiles,
  });
  lines.push("", `#### ⚠️ Needs your review (${reviewItems.length})`, "");
  if (reviewItems.length === 0) {
    lines.push("Nothing else was found. Still run your tests after upgrading.");
  } else {
    lines.push(REVIEW_INTRO, "");
    addItems(lines, reviewItems, MAX_COMMENT_LENGTH);
  }
  return lines;
};

export const buildUpgradeComment = ({
  report,
  fixes,
  push,
  configNote,
  baseRange,
  headRange,
  fromFork,
}: UpgradeCommentInput): string => {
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
      lines.push(`| 🔧 Safe auto-fixes available | ${fixes.summary.autoFixable} |`);
    }
  }

  lines.push("", `**[Open the full report](${reportUrl})**: every line, why it breaks, and how to fix it.`);

  if (fixes && push) {
    lines.push("", ...pushSection(report, fixes, push));
  }

  if (configNote) {
    lines.push("", `⚠️ ${configNote}`);
  }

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
