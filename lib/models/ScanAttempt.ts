import mongoose, { Schema } from "mongoose";

const KEEP_FOR_SECONDS = 60 * 60;

export interface ScanAttemptDoc {
  ipHash: string;
  createdAt: Date;
}

const scanAttemptSchema = new Schema<ScanAttemptDoc>({
  ipHash: { type: String, required: true },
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
