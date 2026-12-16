import mongoose from "mongoose";
import { isRateLimitError, toUserError } from "./github";
import { ScanError } from "./scanError";

export const errorResponse = (status: number, message: string) => {
  return Response.json({ error: message }, { status: status });
};

// Turns any error into a short, friendly JSON response. The details go to the
// server log only, never to the browser.
export const handleApiError = (error: unknown, label: string) => {
  if (error instanceof ScanError) {
    return errorResponse(error.status, error.message);
  }

  if (isRateLimitError(error)) {
    return errorResponse(429, toUserError(error));
  }

  if (error instanceof mongoose.Error.MongooseServerSelectionError) {
    console.error("Database unreachable:", error);
    return errorResponse(503, "Our database is unavailable right now. Please try again in a minute.");
  }

  console.error(`Unexpected ${label} error:`, error);
  return errorResponse(500, "Something went wrong on our side. Please try again.");
};

// Reads a JSON body. Returns undefined when the body isn't valid JSON.
export const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
};
