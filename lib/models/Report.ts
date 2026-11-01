// The shape of a saved report in MongoDB. It mirrors ScanResult from lib/scanRepo.ts,
// plus `createdAt`, which Mongoose fills in automatically.
import mongoose, { Schema } from "mongoose";
import type { FileReport, ScanResult, SkippedFile } from "../scanRepo";
import type { Finding } from "../scanner";

// What one report document looks like in the database.
export interface ReportDoc extends ScanResult {
  createdAt: Date;
}

// `new Schema<Finding>(...)` tells Mongoose (and TypeScript) which TypeScript type this schema stores,
// so a typo in a field name shows up as an error.
//
// `_id: false` on the small inner schemas: findings and files don't need their own ids, only the report does.
// That keeps the documents smaller.
const findingSchema = new Schema<Finding>(
  {
    ruleId: { type: String, required: true },
    file: { type: String, required: true },
    line: { type: Number, required: true },
    column: { type: Number, required: true },
    code: { type: String, required: true },
    fix: { type: String, required: true },
    message: { type: String, required: true },
    confidence: { type: String, enum: ["high", "medium"], required: true },
  },
  { _id: false },
);

const fileReportSchema = new Schema<FileReport>(
  {
    path: { type: String, required: true },
    findings: { type: [findingSchema], default: [] },
  },
  { _id: false },
);

const skippedFileSchema = new Schema<SkippedFile>(
  {
    path: { type: String, required: true },
    reason: { type: String, enum: ["parse-error", "download-error"], required: true },
  },
  { _id: false },
);

const reportSchema = new Schema<ReportDoc>(
  {
    owner: { type: String, required: true },
    repo: { type: String, required: true },
    branch: { type: String, required: true },
    sha: { type: String, required: true },
    // Not `required`: Mongoose treats "" as missing, and "" is how we save "the whole repo".
    folder: { type: String, default: "" },
    files: { type: [fileReportSchema], default: [] },
    skipped: { type: [skippedFileSchema], default: [] },
    summary: {
      totalFindings: { type: Number, required: true },
      byKind: {
        removed: { type: Number, required: true },
        behavior: { type: Number, required: true },
      },
      // { R1: 2, C3: 1 }: the keys depend on which rules matched, so it's a free-form object ("Mixed").
      byRule: { type: Schema.Types.Mixed, default: {} },
      filesScanned: { type: Number, required: true },
      filesWithFindings: { type: Number, required: true },
      filesSkipped: { type: Number, required: true },
    },
    truncated: { type: Boolean, default: false },
    durationMs: { type: Number, required: true },
  },
  {
    // Adds `createdAt` automatically when a report is saved (we don't need `updatedAt`).
    timestamps: { createdAt: true, updatedAt: false },
    // Save empty objects too, so byRule is always there as {} even when nothing was found.
    minimize: false,
  },
);

// The cache key: one report per repo + commit + folder.
// `unique` makes MongoDB itself refuse a duplicate, even if two people scan the same repo at the same moment.
reportSchema.index({ owner: 1, repo: 1, sha: 1, folder: 1 }, { unique: true });

// ---------- Create the model (only once) ----------
// After a hot reload in development, this file runs again, but Mongoose still remembers the model
// from last time. Calling mongoose.model("Report", ...) a second time would throw
// "Cannot overwrite model once compiled", so we reuse the existing one when it's there.
const createReportModel = () => {
  const existingModel = mongoose.models.Report as mongoose.Model<ReportDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<ReportDoc>("Report", reportSchema);
};

export const Report = createReportModel();
