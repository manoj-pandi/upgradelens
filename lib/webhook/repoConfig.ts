import { RequestError, type Octokit } from "octokit";
import { parse } from "yaml";
import { z } from "zod";
import { isRateLimitError } from "../github";

// The repo owner's settings, from .github/upgradelens.yml at the pull request's head commit:
//
//   autofix: false   # comment only, never push fixes
//
// No file = the defaults. A broken file = the defaults, plus a short note in the comment.

export const CONFIG_PATH = ".github/upgradelens.yml";

// A settings file is a few lines. Anything bigger is not ours to parse.
const MAX_CONFIG_BYTES = 10_000;

// .strict(): an unknown key (a typo like "autofx") makes the file invalid, so the
// owner hears about it instead of the setting being silently ignored.
const configSchema = z
  .object({
    autofix: z.boolean().default(true),
  })
  .strict();

export interface RepoConfig {
  autofix: boolean;
  note: string | null; // a sentence for the comment when the file had a problem
}

export const CONFIG_NOTES = {
  invalid: `\`${CONFIG_PATH}\` isn't valid, so UpgradeLens used the default settings. It should only contain \`autofix: true\` or \`autofix: false\`.`,
  unreadable: `UpgradeLens couldn't read \`${CONFIG_PATH}\`, so to be safe it didn't push any fixes this time.`,
};

const DEFAULTS: RepoConfig = { autofix: true, note: null };

// Turns the file's text into settings. Exported for tests.
export const parseConfig = (text: string): RepoConfig => {
  let data: unknown;
  try {
    data = parse(text);
  } catch {
    return { ...DEFAULTS, note: CONFIG_NOTES.invalid };
  }
  // An empty file (or one with only comments) parses to null: the defaults.
  if (data === null || data === undefined) return DEFAULTS;

  const result = configSchema.safeParse(data);
  if (!result.success) return { ...DEFAULTS, note: CONFIG_NOTES.invalid };
  return { autofix: result.data.autofix, note: null };
};

export const readRepoConfig = async (octokit: Octokit, owner: string, repo: string, sha: string): Promise<RepoConfig> => {
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path: CONFIG_PATH, ref: sha });
    if (Array.isArray(data) || data.type !== "file" || typeof data.content !== "string" || data.size > MAX_CONFIG_BYTES) {
      return { ...DEFAULTS, note: CONFIG_NOTES.invalid };
    }
    return parseConfig(Buffer.from(data.content, "base64").toString("utf8"));
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return DEFAULTS;
    if (isRateLimitError(error)) throw error;
    // We don't know what the file says. It might say "autofix: false", so we don't push.
    console.error("Webhook: couldn't read the settings file:", error instanceof Error ? error.message : error);
    return { autofix: false, note: CONFIG_NOTES.unreadable };
  }
};
