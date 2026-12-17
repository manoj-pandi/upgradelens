import { createHash } from "node:crypto";
import { connectDB } from "./db";
import { ScanAttempt, type LimitedAction } from "./models/ScanAttempt";
import { ScanError } from "./scanError";

export const SCAN_LIMIT = 5;
export const FIXES_LIMIT = 30;
export const PR_LIMIT = 5;
export const INSTALLED_CHECK_LIMIT = 60;
export const SCAN_WINDOW_MS = 60 * 60 * 1000;

// How many times per hour one visitor may do each action, and what we tell them when they hit it.
const LIMITS: Record<LimitedAction, { max: number; message: string }> = {
  scan: {
    max: SCAN_LIMIT,
    message: `You've started ${SCAN_LIMIT} new scans in the last hour. Please try again later. Reports that were already scanned still open right away.`,
  },
  fixes: {
    max: FIXES_LIMIT,
    message: `You've loaded auto-fixes ${FIXES_LIMIT} times in the last hour. Please try again later.`,
  },
  pr: {
    max: PR_LIMIT,
    message: `You've tried to open ${PR_LIMIT} pull requests in the last hour. Please try again later.`,
  },
  installed: {
    max: INSTALLED_CHECK_LIMIT,
    message: `You've checked GitHub App access ${INSTALLED_CHECK_LIMIT} times in the last hour. Please try again later.`,
  },
};

export const getClientIp = (request: Request): string => {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  return "unknown";
};

const hashIp = (ip: string): string => {
  return createHash("sha256").update(ip).digest("hex");
};

// Old records (saved before `action` existed) have no action field: they are scans.
const actionFilter = (action: LimitedAction) => {
  if (action === "scan") {
    return { $or: [{ action: "scan" as const }, { action: { $exists: false } }] };
  }
  return { action: action };
};

export const checkRateLimit = async (ip: string, action: LimitedAction): Promise<void> => {
  await connectDB();
  await ScanAttempt.init();

  const ipHash = hashIp(ip);
  const windowStart = new Date(Date.now() - SCAN_WINDOW_MS);
  const limit = LIMITS[action];

  const recent = await ScanAttempt.countDocuments({
    ipHash: ipHash,
    createdAt: { $gte: windowStart },
    ...actionFilter(action),
  });
  if (recent >= limit.max) {
    throw new ScanError(limit.message, 429);
  }

  await ScanAttempt.create({ ipHash: ipHash, action: action });
};

// Kept so the scan route and its tests don't change.
export const checkScanLimit = async (ip: string): Promise<void> => {
  await checkRateLimit(ip, "scan");
};
