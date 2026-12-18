import mongoose, { Schema } from "mongoose";

// One record per webhook delivery GitHub sends (X-GitHub-Delivery).
// The unique index makes a redelivered event a no-op: the second insert fails.
const KEEP_FOR_SECONDS = 7 * 24 * 60 * 60;

export interface WebhookDeliveryDoc {
  deliveryId: string;
  createdAt: Date;
}

const webhookDeliverySchema = new Schema<WebhookDeliveryDoc>({
  deliveryId: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now, expires: KEEP_FOR_SECONDS },
});

const createWebhookDeliveryModel = () => {
  const existingModel = mongoose.models.WebhookDelivery as mongoose.Model<WebhookDeliveryDoc> | undefined;
  if (existingModel) {
    return existingModel;
  }
  return mongoose.model<WebhookDeliveryDoc>("WebhookDelivery", webhookDeliverySchema);
};

export const WebhookDelivery = createWebhookDeliveryModel();
