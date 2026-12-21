import mongoose from "mongoose";

const conceptSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    whyItMatters: { type: String, default: "" },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true },
    options: [{ type: String, required: true }],
    answerIndex: { type: Number, required: true, min: 0 },
    hint: { type: String, default: "" },
  },
  { _id: false }
);

const outputSchema = new mongoose.Schema(
  {
    explanation: { type: String, required: true },
    prerequisites: { type: [String], default: [] },
    realLifeExample: { type: String, default: "" },
    concepts: { type: [conceptSchema], default: [] },
    practiceQuestions: { type: [questionSchema], default: [] },
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: ["user", "assistant"] },
    input: { type: String },
    attachment: { type: attachmentSchema },
    output: { type: outputSchema },
    provider: { type: String, enum: ["local-flask", "gemini-fallback"] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const chatSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    level: {
      type: String,
      required: true,
      enum: ["beginner", "intermediate", "advanced"],
      default: "beginner",
    },
    language: {
      type: String,
      required: true,
      enum: ["en", "hi", "bn", "ta", "te", "mr"],
      default: "en",
    },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true }
);

chatSchema.index({ userId: 1, updatedAt: -1 });

export const Chat = mongoose.model("Chat", chatSchema);
