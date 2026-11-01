// Everything the app does with saved reports: look one up, save one, read one for the report page.
// The API route and the report page only use these functions; they never touch Mongoose directly.
import { mongo } from "mongoose";
import { connectDB } from "./db";
import { Report, type ReportDoc } from "./models/Report";
import type { ScanResult } from "./scanRepo";

// A report as the report page receives it: plain data that can be sent to the browser.
// MongoDB's `_id` becomes a normal `id` string, and the date becomes text.
export interface SavedReport extends ScanResult {
  id: string;
  createdAt: string;
}

// What makes a report unique: the same repo, commit, and folder always give the same report.
export interface ReportKey {
  owner: string;
  repo: string;
  sha: string;
  folder: string; // "" = whole repo
}

// GitHub ignores upper/lower case in names ("Expressjs/Express" is the same repo as "expressjs/express"),
// so we store and search in lowercase. Otherwise the same repo could be scanned and saved twice.
const normalizeKey = (key: ReportKey): ReportKey => {
  return {
    owner: key.owner.toLowerCase(),
    repo: key.repo.toLowerCase(),
    sha: key.sha,
    folder: key.folder,
  };
};

// Connects, and makes sure the unique index exists before we rely on it.
// Report.init() only does real work the first time; after that it returns right away.
const getReady = async () => {
  await connectDB();
  await Report.init();
};

// MongoDB ids are exactly 24 characters, each 0-9 or a-f, like "665f1c2e9b1d4a0012345678".
// The regular expression below checks exactly that:
//   ^ and $   = the whole text, start to end
//   [a-f0-9]  = one character that is a-f or 0-9
//   {24}      = exactly 24 of them
//   i         = also allow capital A-F
// Checking first means a random URL like /report/hello shows "not found" instead of crashing the query.
const isValidReportId = (id: string): boolean => {
  return /^[a-f0-9]{24}$/i.test(id);
};

// Returns the id of the saved report for this repo + commit + folder, or null if it was never scanned.
export const findReportId = async (key: ReportKey): Promise<string | null> => {
  await getReady();
  const found = await Report.findOne(normalizeKey(key)).select("_id").lean();
  if (!found) {
    return null;
  }
  return String(found._id);
};

// Saves a new report and returns its id.
export const saveReport = async (result: ScanResult): Promise<string> => {
  await getReady();

  // Store owner and repo in lowercase (see normalizeKey).
  const reportToSave = {
    ...result,
    owner: result.owner.toLowerCase(),
    repo: result.repo.toLowerCase(),
  };

  try {
    const savedDoc = await Report.create(reportToSave);
    return String(savedDoc._id);
  } catch (error) {
    // Error code 11000 means "duplicate key": someone else scanned the same repo + commit + folder
    // a moment before us, and the unique index refused our copy. That's fine: their report is identical,
    // so we return its id instead.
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

// Turns a report from the database into plain data for the page:
// `_id` (a MongoDB ObjectId) becomes an `id` string, and the date becomes text.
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

// Reads one report for the report page. Returns null if the id is malformed or no report has it.
export const getReport = async (id: string): Promise<SavedReport | null> => {
  if (!isValidReportId(id)) {
    return null;
  }
  await getReady();

  // .lean() returns plain objects instead of full Mongoose documents: faster, and safe to pass to React.
  const doc = await Report.findById(id).lean();
  if (!doc) {
    return null;
  }
  return toSavedReport(String(doc._id), doc);
};
