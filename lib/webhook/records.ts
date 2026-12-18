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
  const found = await WebhookRun.exists({ createdSha: sha.toLowerCase() });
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

// Owner and repo are stored in lowercase, so "Manoj-Pandi" and "manoj-pandi" are the same repo.
const runFilter = (key: Omit<RunKey, "installationId">) => ({
  owner: key.owner.toLowerCase(),
  repo: key.repo.toLowerCase(),
  prNumber: key.prNumber,
  headSha: key.headSha,
});

// true = nobody handled this PR commit yet, and now it's ours to handle.
export const claimRun = async (key: RunKey): Promise<boolean> => {
  await getReady();
  try {
    await WebhookRun.create({ ...key, ...runFilter(key) });
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
};

// Saves the sha of the commit we just pushed, so the webhook it causes is ignored (isOurCommit).
export const markOurCommit = async (key: Omit<RunKey, "installationId">, createdSha: string): Promise<void> => {
  await getReady();
  await WebhookRun.updateOne(runFilter(key), { $set: { createdSha: createdSha.toLowerCase() } });
};

// true when a NEWER commit of this pull request has its own run. That run owns the
// comment, so an older run must not write over it.
export const hasNewerRun = async (key: Omit<RunKey, "installationId">): Promise<boolean> => {
  await getReady();
  const latest = await WebhookRun.findOne({
    owner: key.owner.toLowerCase(),
    repo: key.repo.toLowerCase(),
    prNumber: key.prNumber,
  })
    .sort({ createdAt: -1 })
    .select({ headSha: 1 })
    .lean();
  return latest !== null && latest.headSha.toLowerCase() !== key.headSha.toLowerCase();
};
