import semver from "semver";
import { fetchVersions, newestStable, type FetchLike } from "./checkVersions";
import { capSources, collectSources } from "./collect";
import { REVIEW_NOTE, draftFileSchema, type DraftFile } from "./draftSchema";
import { askForRules, finishRules, type GenerateJson } from "./draftRules";
import { buildPrompt } from "./prompt";
import type { WatchedPackage } from "./watched";

// C2: from a new version number to a checked draft file. Every step that talks to the
// outside world (npm, GitHub, Gemini) is passed in, so tests can replace it.

// The version to compare FROM: the newest stable version of an earlier major.
// 5.0.0 → 4.22.3. 6.0.0 → the newest 5.x.
export const previousMajorVersion = (versions: string[], to: string): string | null => {
  const major = semver.major(to);
  return newestStable(versions.filter((version) => semver.valid(version) && semver.major(version) < major));
};

export interface BuildDraftInput {
  watched: WatchedPackage;
  to: string;
  model: string;
  generate: GenerateJson;
  fetchFn?: FetchLike;
  now?: Date;
}

export const buildDraft = async ({ watched, to, model, generate, fetchFn = fetch, now = new Date() }: BuildDraftInput): Promise<DraftFile> => {
  const versions = await fetchVersions(watched.package, fetchFn);
  if (!versions.includes(to)) {
    throw new Error(`${watched.package} ${to} isn't published on npm, so there is nothing to read about it yet.`);
  }
  const from = previousMajorVersion(versions, to);
  if (!from) {
    throw new Error(`${watched.package} has no stable version before major ${semver.major(to)}, so there is nothing to compare.`);
  }
  console.log(`Comparing ${watched.package} ${from} → ${to}.`);

  const sources = await collectSources(watched, from, to, fetchFn);
  if (sources.length === 0) {
    throw new Error(`No release notes or type changes were found for ${watched.package} ${from} → ${to}.`);
  }
  const capped = capSources(sources);
  for (const source of capped.info) {
    console.log(`  source: ${source.title} (${source.chars} characters${source.cut ? ", cut" : ""})`);
  }

  const prompt = buildPrompt({ packageName: watched.package, from, to, sources: capped.sent, inputCut: capped.cut });
  console.log(`Asking ${model} for draft rules…`);
  const aiRules = await askForRules(generate, prompt);
  const { rules, dropped } = finishRules(aiRules, new Set(capped.sent.map((source) => source.url)));

  // Checked once more as a whole, so a bug on our side can't write a broken file either.
  return draftFileSchema.parse({
    package: watched.package,
    fromVersion: from,
    toVersion: to,
    model: model,
    createdAt: now.toISOString(),
    note: REVIEW_NOTE,
    inputCut: capped.cut,
    sources: capped.info,
    droppedRules: dropped,
    rules: rules,
  });
};
