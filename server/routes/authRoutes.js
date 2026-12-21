import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

const router = Router();
const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;

const signToken = (user) =>
  jwt.sign(
    { sub: String(user._id), username: user.username },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );

router.post("/register", async (req, res, next) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!USERNAME_RE.test(username) || password.length < 8) {
      return res.status(400).json({
        error: "Username (3-30 chars: a-z, 0-9, _ or .) and 8+ char password required.",
      });
    }
    if (await User.findOne({ username }).lean()) {
      return res.status(409).json({ error: "Username already taken." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, passwordHash });
    return res.status(201).json({
      token: signToken(user),
      user: { id: user._id, username: user.username },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: "Username already taken." });
    }
    next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const user = await User.findOne({ username }).select("+passwordHash");

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    return res.json({
      token: signToken(user),
      user: { id: user._id, username: user.username },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
