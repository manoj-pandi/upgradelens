import { connectDB } from "../db";
import { FixesCache } from "../models/FixesCache";
import type { ReportKey } from "../reports";
import { FILE_UNAVAILABLE } from "./computeFixes";
import type { FixesResponse } from "./types";
import { FIX_ENGINE_VERSION } from "./version";

// Report pages are public, so without this cache every view would download
// files again and spend the shared GitHub token that scans also need.

const getReady = async () => {
  await connectDB();
  await FixesCache.init();
};

// The key comes from the saved report, so owner and repo are already lowercase.
const toFilter = (key: ReportKey) => {
  return { owner: key.owner, repo: key.repo, sha: key.sha, folder: key.folder, engineVersion: FIX_ENGINE_VERSION };
};

export const getCachedFixes = async (key: ReportKey): Promise<FixesResponse | null> => {
  await getReady();
  const doc = await FixesCache.findOne(toFilter(key)).lean();
  if (!doc) {
    return null;
  }
  return doc.response;
};

// A file we couldn't download is usually a short GitHub hiccup. Caching that
// would hide its fixes for 30 days, so such results are not saved.
const hasUnavailableFile = (response: FixesResponse): boolean => {
  return response.files.some((file) => file.skipped.some((item) => item.reason === FILE_UNAVAILABLE));
};

export const saveCachedFixes = async (key: ReportKey, response: FixesResponse): Promise<void> => {
  if (hasUnavailableFile(response)) {
    return;
  }

  try {
    await getReady();
    // Upsert: if two views computed the same fixes at the same time, the first one wins.
    await FixesCache.updateOne(toFilter(key), { $setOnInsert: { response: response } }, { upsert: true });
  } catch (error) {
    // The fixes were still computed and sent; only the cache write failed.
    console.error("Couldn't cache fixes:", error instanceof Error ? error.message : error);
  }
};
