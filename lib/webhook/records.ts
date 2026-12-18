import { mongo } from "mongoose";
import { connectDB } from "../db";
import { WebhookDelivery } from "../models/WebhookDelivery";
import { WebhookRun } from "../models/WebhookRun";

// MongoDB records that keep the webhook safe: no double work, no loops, a per-installation limit.
// Each "claim" INSERTS first. If the unique index says it already exists, someone else
// handled it, so we stop. (Checking first and inserting after could let two requests both pass.)

export const RUNS_PER_INSTALLATION_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;

const isDuplicateKey = (error: unknown): boolean => {
  return error instanceof mongo.MongoServerError && error.code === 11000;
};

const getReady = async () => {
  await connectDB();
  await Promise.all([WebhookDelivery.init(), WebhookRun.init()]);
};

// true = this delivery is new. false = GitHub sent it before (a redelivery).
export const claimDelivery = async (deliveryId: string): Promise<boolean> => {
  await getReady();
  try {
    await WebhookDelivery.create({ deliveryId: deliveryId });
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
};

// true when we pushed this commit ourselves (auto-fix). Its webhook must be ignored.
export const isOurCommit = async (sha: string): Promise<boolean> => {
  await getReady();
  const found = await WebhookRun.exists({ createdSha: sha });
  return found !== null;
};

export const countRecentRuns = async (installationId: number): Promise<number> => {
  await getReady();
  return WebhookRun.countDocuments({
    installationId: installationId,
    createdAt: { $gte: new Date(Date.now() - HOUR_MS) },
  });
};

export interface RunKey {
  installationId: number;
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
}

// true = nobody handled this PR commit yet, and now it's ours to handle.
export const claimRun = async (key: RunKey): Promise<boolean> => {
  await getReady();
  try {
    await WebhookRun.create({ ...key, owner: key.owner.toLowerCase(), repo: key.repo.toLowerCase() });
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
};
