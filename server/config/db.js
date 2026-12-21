import mongoose from "mongoose";

let connected = false;

export async function connectDB() {
  if (connected || mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(process.env.MONGO_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
  });
  connected = true;
  console.log(`[DB] Connected: ${mongoose.connection.host}`);
  return mongoose.connection;
}
