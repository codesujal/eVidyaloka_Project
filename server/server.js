import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json({ limit: "64kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  })
);

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRoutes);
app.use("/api/chats", chatRoutes);

app.use((err, _req, res, _next) => {
  const status = err.statusCode || err.status || 500;
  console.error("[ERR]", err.message);
  res.status(status).json({
    error: status === 400 ? "Invalid request body." : "Internal server error.",
  });
});

if (!process.env.JWT_SECRET) {
  console.error("[BOOT] JWT_SECRET is required");
  process.exit(1);
}

connectDB()
  .then(() => app.listen(PORT, () => console.log(`[SERVER] http://localhost:${PORT}`)))
  .catch((err) => {
    console.error("[BOOT]", err.message);
    process.exit(1);
  });
