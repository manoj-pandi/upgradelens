import mongoose, { Schema } from "mongoose";

const KEEP_FOR_SECONDS = 60 * 60;

// What the visitor did. Each action has its own hourly limit.
// Records saved before this field existed have no `action` and count as "scan".
export type LimitedAction = "scan" | "fixes" | "pr" | "installed";

export interface ScanAttemptDoc {
  ipHash: string;
  action: LimitedAction;
  createdAt: Date;
}

const scanAttemptSchema = new Schema<ScanAttemptDoc>({
  ipHash: { type: String, required: true },
  action: { type: String, enum: ["scan", "fixes", "pr", "installed"], default: "scan" },
  createdAt: { type: Date, default: Date.now, expires: KEEP_FOR_SECONDS },
});

scanAttemptSchema.index({ ipHash: 1, createdAt: 1 });

const createScanAttemptModel = () => {
  const existingModel = mongoose.models.ScanAttempt as mongoose.Model<ScanAttemptDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<ScanAttemptDoc>("ScanAttempt", scanAttemptSchema);
};

export const ScanAttempt = createScanAttemptModel();
