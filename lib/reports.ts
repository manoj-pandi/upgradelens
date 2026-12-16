import { mongo } from "mongoose";
import { connectDB } from "./db";
import { Report, type ReportDoc } from "./models/Report";
import type { ScanResult } from "./scanRepo";

export interface SavedReport extends ScanResult {
  id: string;
  createdAt: string;
}

export interface ReportKey {
  owner: string;
  repo: string;
  sha: string;
  folder: string;
}

const normalizeKey = (key: ReportKey): ReportKey => {
  return {
    owner: key.owner.toLowerCase(),
    repo: key.repo.toLowerCase(),
    sha: key.sha,
    folder: key.folder,
  };
};

const getReady = async () => {
  await connectDB();
  await Report.init();
};

const isValidReportId = (id: string): boolean => {
  return /^[a-f0-9]{24}$/i.test(id);
};

export const findReportId = async (key: ReportKey): Promise<string | null> => {
  await getReady();
  const found = await Report.findOne(normalizeKey(key)).select("_id").lean();
  if (!found) {
    return null;
  }
  return String(found._id);
};

export const saveReport = async (result: ScanResult): Promise<string> => {
  await getReady();

  const reportToSave = {
    ...result,
    owner: result.owner.toLowerCase(),
    repo: result.repo.toLowerCase(),
  };

  try {
    const savedDoc = await Report.create(reportToSave);
    return String(savedDoc._id);
  } catch (error) {
    const isDuplicate = error instanceof mongo.MongoServerError && error.code === 11000;
    if (isDuplicate) {
      const existingId = await findReportId(reportToSave);
      if (existingId) {
        return existingId;
      }
    }
    throw error;
  }
};

const toSavedReport = (id: string, doc: ReportDoc): SavedReport => {
  return {
    id: id,
    owner: doc.owner,
    repo: doc.repo,
    branch: doc.branch,
    sha: doc.sha,
    folder: doc.folder,
    files: doc.files,
    skipped: doc.skipped,
    summary: doc.summary,
    truncated: doc.truncated,
    durationMs: doc.durationMs,
    createdAt: doc.createdAt.toISOString(),
  };
};

export const getReport = async (id: string): Promise<SavedReport | null> => {
  if (!isValidReportId(id)) {
    return null;
  }
  await getReady();

  const doc = await Report.findById(id).lean();
  if (!doc) {
    return null;
  }
  return toSavedReport(String(doc._id), doc);
};

// Loads a saved scan by its cache key (the same key the scan route uses).
export const findReport = async (key: ReportKey): Promise<SavedReport | null> => {
  await getReady();

  const doc = await Report.findOne(normalizeKey(key)).lean();
  if (!doc) {
    return null;
  }
  return toSavedReport(String(doc._id), doc);
};
