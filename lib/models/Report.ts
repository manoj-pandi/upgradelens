import mongoose, { Schema } from "mongoose";
import type { FileReport, ScanResult, SkippedFile } from "../scanRepo";
import type { Finding } from "../scanner";

export interface ReportDoc extends ScanResult {
  createdAt: Date;
}

const findingSchema = new Schema<Finding>(
  {
    ruleId: { type: String, required: true },
    file: { type: String, required: true },
    line: { type: Number, required: true },
    column: { type: Number, required: true },
    code: { type: String, required: true },
    fix: { type: String, default: null },
    note: { type: String },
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
    folder: { type: String, default: "" },
    files: { type: [fileReportSchema], default: [] },
    skipped: { type: [skippedFileSchema], default: [] },
    summary: {
      totalFindings: { type: Number, required: true },
      byKind: {
        removed: { type: Number, required: true },
        behavior: { type: Number, required: true },
      },
      byRule: { type: Schema.Types.Mixed, default: {} },
      filesScanned: { type: Number, required: true },
      filesWithFindings: { type: Number, required: true },
      filesSkipped: { type: Number, required: true },
    },
    truncated: { type: Boolean, default: false },
    durationMs: { type: Number, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    minimize: false,
  },
);

reportSchema.index({ owner: 1, repo: 1, sha: 1, folder: 1 }, { unique: true });

// ---------- Create the model (only once) ----------
const createReportModel = () => {
  const existingModel = mongoose.models.Report as mongoose.Model<ReportDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<ReportDoc>("Report", reportSchema);
};

export const Report = createReportModel();
