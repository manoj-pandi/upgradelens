import mongoose, { Schema } from "mongoose";

// One record per pull request commit we handle (repo + PR + head sha).
// - The unique index means each commit is handled once, even if GitHub sends several events.
// - Counting recent records per installation gives the "20 runs per hour" limit.
// - createdSha (filled in by the auto-fix step later) marks commits WE pushed,
//   so the webhook they trigger is ignored and we never loop.
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60;

export interface WebhookRunDoc {
  installationId: number;
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  createdSha?: string;
  createdAt: Date;
}

const webhookRunSchema = new Schema<WebhookRunDoc>({
  installationId: { type: Number, required: true },
  owner: { type: String, required: true },
  repo: { type: String, required: true },
  prNumber: { type: Number, required: true },
  headSha: { type: String, required: true },
  createdSha: { type: String },
  createdAt: { type: Date, default: Date.now, expires: KEEP_FOR_SECONDS },
});

webhookRunSchema.index({ owner: 1, repo: 1, prNumber: 1, headSha: 1 }, { unique: true });
webhookRunSchema.index({ installationId: 1, createdAt: 1 });
webhookRunSchema.index({ createdSha: 1 }, { sparse: true });

const createWebhookRunModel = () => {
  const existingModel = mongoose.models.WebhookRun as mongoose.Model<WebhookRunDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<WebhookRunDoc>("WebhookRun", webhookRunSchema);
};

export const WebhookRun = createWebhookRunModel();
