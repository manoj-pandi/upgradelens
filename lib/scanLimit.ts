import { createHash } from "node:crypto";
import { connectDB } from "./db";
import { ScanAttempt } from "./models/ScanAttempt";
import { ScanError } from "./scanError";

export const SCAN_LIMIT = 5;
export const SCAN_WINDOW_MS = 60 * 60 * 1000;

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

export const checkScanLimit = async (ip: string): Promise<void> => {
  await connectDB();
  await ScanAttempt.init();

  const ipHash = hashIp(ip);
  const windowStart = new Date(Date.now() - SCAN_WINDOW_MS);

  const recentScans = await ScanAttempt.countDocuments({ ipHash: ipHash, createdAt: { $gte: windowStart } });
  if (recentScans >= SCAN_LIMIT) {
    throw new ScanError(
      `You've started ${SCAN_LIMIT} new scans in the last hour. Please try again later. Reports that were already scanned still open right away.`,
      429,
    );
  }

  await ScanAttempt.create({ ipHash: ipHash });
};
