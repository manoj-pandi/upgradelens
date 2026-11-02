import mongoose from "mongoose";

interface GlobalWithMongoose {
  mongoosePromise?: Promise<typeof mongoose>;
}
const globalStore = globalThis as unknown as GlobalWithMongoose;

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to your .env file.");
  }

  if (!globalStore.mongoosePromise) {
    globalStore.mongoosePromise = mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      bufferCommands: false,
    });
  }

  try {
    return await globalStore.mongoosePromise;
  } catch (error) {
    globalStore.mongoosePromise = undefined;
    throw error;
  }
};
