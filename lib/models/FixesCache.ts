import mongoose, { Schema } from "mongoose";
import type { FixesResponse } from "../fixes/types";

const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60; // 30 days

// The /api/fixes response for one report. Only what the browser gets:
// never the fixed file contents.
export interface FixesCacheDoc {
  owner: string;
  repo: string;
  sha: string;
  folder: string;
  engineVersion: number;
  response: FixesResponse;
  createdAt: Date;
}

const fixesCacheSchema = new Schema<FixesCacheDoc>(
  {
    owner: { type: String, required: true },
    repo: { type: String, required: true },
    sha: { type: String, required: true },
    folder: { type: String, default: "" },
    engineVersion: { type: Number, required: true },
    response: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now, expires: KEEP_FOR_SECONDS },
  },
  { minimize: false },
);

// Same key as the report cache, plus the engine version.
fixesCacheSchema.index({ owner: 1, repo: 1, sha: 1, folder: 1, engineVersion: 1 }, { unique: true });

const createFixesCacheModel = () => {
  const existingModel = mongoose.models.FixesCache as mongoose.Model<FixesCacheDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<FixesCacheDoc>("FixesCache", fixesCacheSchema);
};

export const FixesCache = createFixesCacheModel();
