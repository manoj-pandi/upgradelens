import { z } from "zod";

const GITHUB_REPO_URL = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+?(?:\.git)?\/?$/;

function normalizeRepoUrl(value: string) {
  let url = value.trim();
  if (/^github\.com\//i.test(url)) url = "https://" + url;
  url = url.replace(/^http:\/\//i, "https://");
  return url;
}

export const repoUrlSchema = z
  .string()
  .trim()
  .min(1, "Paste a GitHub repo URL to start.")
  .transform(normalizeRepoUrl)
  .pipe(
    z
      .string()
      .refine((v) => !/\/(tree|blob)\//.test(v), "Use the repo's main URL, without /tree/... or /blob/...")
      .regex(GITHUB_REPO_URL, "Use a repo URL like https://github.com/owner/repo"),
  );

export const folderSchema = z
  .string()
  .trim()
  .max(200, "That folder path is too long.")
  .refine((v) => !v.startsWith("/"), "Use a path inside the repo, like src/ (no leading /).")
  .refine((v) => !v.split("/").includes(".."), "The folder can't contain '..'.")
  .refine((v) => /^[\w./-]*$/.test(v), "Use only letters, numbers, -, _, . and /.")
  .transform((v) => (v === "" ? undefined : v.replace(/\/+$/, "") + "/"));

export const scanRequestSchema = z.object({
  url: repoUrlSchema,
  folder: folderSchema.optional(),
});

export type ScanRequest = z.infer<typeof scanRequestSchema>;
export type ScanField = keyof ScanRequest;

// ---------- Fixes and pull requests ----------

// Same character rules as the repo URL above. A full 40-character commit SHA,
// so a request always points at one exact commit.
export const fixRequestSchema = z.object({
  owner: z.string().regex(/^[A-Za-z0-9-]{1,39}$/, "Invalid repo owner."),
  repo: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/, "Invalid repo name."),
  commitSha: z.string().regex(/^[a-f0-9]{40}$/i, "Invalid commit SHA."),
  folder: folderSchema.optional(),
});

export type FixRequest = z.infer<typeof fixRequestSchema>;

// GET /api/github/installed?owner=&repo=&reportId=&sha=
// reportId is optional: it only decides which report page GitHub sends the visitor back to.
// sha is optional: with it, we also look for a PR we already opened for that commit.
export const installedQuerySchema = z.object({
  owner: fixRequestSchema.shape.owner,
  repo: fixRequestSchema.shape.repo,
  reportId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid report id.").optional(),
  sha: fixRequestSchema.shape.commitSha.optional(),
});
