import type { FetchLike } from "./checkVersions";
import type { DraftSource } from "./draftSchema";
import { fetchHistory, fetchReleaseNotes, type SourceText } from "./releaseNotes";
import { fetchTypesDiff } from "./typesDiff";
import type { WatchedPackage } from "./watched";

// Gathers the PUBLIC information about a new version: type-definition diffs and release
// notes. Nothing from user repos is ever collected.

// About 15,000 tokens. Enough for a major version's notes, and well within free-tier limits.
export const MAX_INPUT_CHARS = 60_000;

export const collectSources = async (
  watched: WatchedPackage,
  from: string,
  to: string,
  fetchFn: FetchLike = fetch,
): Promise<SourceText[]> => {
  const sources: SourceText[] = [];

  // Type diffs first: they are short and precise, so they should never be the part that is cut.
  const typesPackages = [watched.typesPackage, ...(watched.relatedTypesPackages ?? [])];
  for (const typesPackage of typesPackages) {
    if (!typesPackage) continue;
    try {
      const diff = await fetchTypesDiff(typesPackage, from, to, fetchFn);
      if (diff) sources.push(diff);
    } catch (error) {
      // Extra information only: the release notes still go ahead.
      console.warn(`Skipped the ${typesPackage} diff: ${error instanceof Error ? error.message : error}`);
    }
  }

  const notes = await fetchReleaseNotes(watched.githubRepo, from, to, fetchFn);
  if (notes.length > 0) {
    sources.push(...notes);
  } else {
    const history = await fetchHistory(watched.githubRepo, from, to, fetchFn);
    if (history) sources.push(history);
  }
  return sources;
};

export interface CappedSources {
  sent: SourceText[]; // what really goes to the AI
  info: DraftSource[]; // what the draft file says about each source
  cut: boolean;
}

// Keeps the total under `max` characters. The source that crosses the limit is cut short,
// and any after it are left out. Both are recorded, so the draft can say so.
export const capSources = (sources: SourceText[], max: number = MAX_INPUT_CHARS): CappedSources => {
  const sent: SourceText[] = [];
  const info: DraftSource[] = [];
  let used = 0;
  let cut = false;

  for (const source of sources) {
    const room = max - used;
    if (room <= 0) {
      cut = true;
      info.push({ url: source.url, title: source.title, chars: 0, cut: true });
      continue;
    }
    const text = source.text.length > room ? source.text.slice(0, room) : source.text;
    const isCut = text.length < source.text.length;
    if (isCut) cut = true;
    sent.push({ ...source, text: text });
    info.push({ url: source.url, title: source.title, chars: text.length, cut: isCut });
    used = used + text.length;
  }
  return { sent, info, cut };
};
