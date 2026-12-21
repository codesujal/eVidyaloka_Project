import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { requireAuth } from "../middleware/authMiddleware.js";
import { aiOrchestrator } from "../services/aiOrchestrator.js";
import { chatRepository } from "../repositories/chatRepository.js";

const router = Router();
const VALID_LEVELS = new Set(["beginner", "intermediate", "advanced"]);
const VALID_LANGUAGES = new Set(["en", "hi", "bn", "ta", "te", "mr"]);
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PROMPT_LENGTH = 1000;
const MAX_MESSAGES_PER_CHAT = 100;
const DEFAULT_IMAGE_PROMPT =
  "Explain what is shown in this photo and help me understand or solve it.";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      const err = new Error("Only JPG, PNG, or WEBP images are allowed.");
      err.statusCode = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

function toAttachmentMeta(file) {
  if (!file) return null;
  return {
    name: String(file.originalname || "photo").slice(0, 160),
    mimeType: file.mimetype,
    size: file.size,
  };
}

function handleOptionalImage(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  upload.single("image")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Image must be 5 MB or smaller." });
    }
    return res.status(400).json({ error: err.message || "Invalid image upload." });
  });
}

router.use(requireAuth);

router.post("/", handleOptionalImage, async (req, res, next) => {
  try {
    const rawPrompt = String(req.body?.prompt || "").trim();
    const prompt = rawPrompt || (req.file ? DEFAULT_IMAGE_PROMPT : "");
    const level = String(req.body?.level || "beginner").trim().toLowerCase();
    const language = String(req.body?.language || "en").trim().toLowerCase();
    const useRag = req.body?.useRag === true || req.body?.useRag === "true";

    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
      return res.status(400).json({
        error: `Enter a prompt (1-${MAX_PROMPT_LENGTH} chars) or attach a photo.`,
      });
    }
    if (!VALID_LEVELS.has(level)) {
      return res.status(400).json({ error: "Invalid level." });
    }
    if (!VALID_LANGUAGES.has(language)) {
      return res.status(400).json({ error: "Unsupported language." });
    }

    const image = req.file
      ? { buffer: req.file.buffer, mimeType: req.file.mimetype }
      : null;

    const generated = await aiOrchestrator.execute(prompt, level, [], language, image, useRag, getReqUserId(req), "pending");
    const titleSource = rawPrompt || (req.file ? `Photo: ${req.file.originalname}` : prompt);
    const title = titleSource.length > 60 ? `${titleSource.slice(0, 57)}...` : titleSource;

    const chat = await chatRepository.createWithFirstExchange({
      userId: req.user.id,
      title,
      level,
      language,
      input: prompt,
      attachment: toAttachmentMeta(req.file),
      generated,
    });
    if (useRag) {
      fetch(`${getFlaskBase()}/rag/chats/${chat._id}/attach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: getReqUserId(req) }),
      }).catch(() => {});
    }
    return res.status(201).json(chat);
  } catch (err) {
    next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const chats = await chatRepository.listByUser(req.user.id, 50);
    return res.json(chats);
  } catch (err) {
    next(err);
  }
});

const ragUpload = multer({ storage: multer.memoryStorage() });
const getReqUserId = (req) => String(req.user?._id || req.user?.id || req.userId || req.user?.userId || "");
const getFlaskBase = () => (process.env.FLASK_AI_URL || "http://127.0.0.1:5001/generate").replace(/\/generate\/?$/, "");

router.post("/rag/upload", ragUpload.single("file"), async (req, res) => {
  const userId = getReqUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  if (!req.file) return res.status(400).json({ error: "No file provided" });
  try {
    const form = new FormData();
    form.append("user_id", userId);
    form.append("chat_id", String(req.body?.chatId || "pending"));
    form.append("file", new Blob([req.file.buffer], { type: req.file.mimetype }), req.file.originalname);
    const r = await fetch(`${getFlaskBase()}/rag/upload`, { method: "POST", body: form });
    return res.status(r.status).json(await r.json());
  } catch {
    return res.status(503).json({ error: "Flask RAG service unavailable" });
  }
});

router.get("/rag/status", async (_req, res) => {
  if (process.env.ENABLE_LOCAL_FLASK !== "true") {
    return res.json({ available: false });
  }
  try {
    const r = await fetch(`${getFlaskBase()}/rag/docs?user_id=ping`, {
      signal: AbortSignal.timeout(1500),
    });
    return res.json({ available: r.ok });
  } catch {
    return res.json({ available: false });
  }
});

router.get("/rag/docs", async (req, res) => {
  const userId = getReqUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  const chatId = String(req.query?.chatId || "");
  try {
    const qs = new URLSearchParams({ user_id: userId, ...(chatId ? { chat_id: chatId } : {}) });
    const r = await fetch(`${getFlaskBase()}/rag/docs?${qs}`);
    return res.status(r.status).json(await r.json());
  } catch {
    return res.status(503).json({ error: "Flask RAG service unavailable" });
  }
});

router.delete("/rag/docs/:docId", async (req, res) => {
  const userId = getReqUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const qs = new URLSearchParams({ user_id: userId });
    const r = await fetch(`${getFlaskBase()}/rag/docs/${req.params.docId}?${qs}`, { method: "DELETE" });
    return res.status(r.status).json(await r.json());
  } catch {
    return res.status(503).json({ error: "Flask RAG service unavailable" });
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid chat ID." });
    }
    const chat = await chatRepository.findByIdForUser(req.params.id, req.user.id);
    if (!chat) return res.status(404).json({ error: "Chat not found." });
    return res.json(chat);
  } catch (err) {
    next(err);
  }
});

router.post("/:id/messages", handleOptionalImage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid chat ID." });
    }
    const rawPrompt = String(req.body?.prompt || "").trim();
    const prompt = rawPrompt || (req.file ? DEFAULT_IMAGE_PROMPT : "");
    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
      return res.status(400).json({
        error: `Enter a prompt (1-${MAX_PROMPT_LENGTH} chars) or attach a photo.`,
      });
    }

    const existing = await chatRepository.findByIdForUser(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: "Chat not found." });
    if (existing.messages.length >= MAX_MESSAGES_PER_CHAT) {
      return res.status(400).json({ error: "Chat message limit reached. Start a new chat." });
    }

    const image = req.file
      ? { buffer: req.file.buffer, mimeType: req.file.mimetype }
      : null;

    const generated = await aiOrchestrator.execute(
      prompt,
      existing.level,
      existing.messages,
      existing.language || "en",
      image
    );
    const updated = await chatRepository.appendExchange(req.params.id, req.user.id, {
      input: prompt,
      attachment: toAttachmentMeta(req.file),
      generated,
    });
    if (!updated) return res.status(404).json({ error: "Chat not found." });
    return res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid chat ID." });
    }
    const deleted = await chatRepository.deleteByIdForUser(req.params.id, req.user.id);
    if (!deleted) return res.status(404).json({ error: "Chat not found." });
    const delUserId = getReqUserId(req);
    if (delUserId) {
      const qs = new URLSearchParams({ user_id: delUserId });
      fetch(`${getFlaskBase()}/rag/chats/${req.params.id}?${qs}`, { method: "DELETE" }).catch(() => {});
    }
    return res.json({ deletedId: deleted._id });
  } catch (err) {
    next(err);
  }
});


export default router;
