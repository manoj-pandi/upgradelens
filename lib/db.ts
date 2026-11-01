// Opens ONE connection to MongoDB and reuses it everywhere.
// Server only: it reads MONGODB_URI, which must never reach the browser.
import mongoose from "mongoose";

// ---------- Why the connection is stored on `globalThis` ----------
// The simple way would be a normal variable in this file:  let connectionPromise = null;
// That doesn't work well in development: Next.js re-runs our files on every save ("hot reload"),
// which resets normal variables. Each reload would open a NEW connection and never close the old one,
// until MongoDB Atlas refuses because of too many connections.
//
// `globalThis` is the one object that survives hot reloads, so we keep the connection there.
// TypeScript doesn't know about our extra property on globalThis, so we describe it with a small
// interface and tell TypeScript to treat globalThis as that shape. This is the standard Next.js +
// Mongoose pattern.
interface GlobalWithMongoose {
  mongoosePromise?: Promise<typeof mongoose>;
}
const globalStore = globalThis as unknown as GlobalWithMongoose;

// Returns the shared connection, opening it on the first call.
// Every function that reads or writes the database awaits this first.
export const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to your .env file.");
  }

  // Start connecting only if nobody has started yet.
  // We store the PROMISE (not the finished connection): if two requests arrive at the same moment,
  // the second one waits for the first one's connection instead of opening its own.
  if (!globalStore.mongoosePromise) {
    globalStore.mongoosePromise = mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000, // give up after 10 seconds instead of hanging the request
      bufferCommands: false, // fail fast if we forgot to connect, instead of silently queueing queries
    });
  }

  try {
    return await globalStore.mongoosePromise;
  } catch (error) {
    // Forget the failed attempt, so the next request tries again instead of reusing the error forever.
    globalStore.mongoosePromise = undefined;
    throw error;
  }
};
