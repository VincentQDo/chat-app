import { createHash, randomBytes, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import db from "../db/database.js";

const run = promisify(db.run.bind(db));
const get = promisify(db.get.bind(db));
const router = Router();
const lifetime = 90 * 24 * 60 * 60 * 1000;

function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}

router.post("/", async (req, res) => {
  const displayName = req.body?.username;
  if (typeof displayName !== "string" || !displayName.trim() || displayName.length > 40) {
    return res.sendStatus(400);
  }
  const user = { id: randomUUID(), displayName: displayName.trim() };
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + lifetime;
  await run("DELETE FROM guest_sessions WHERE expires_at <= ?", Date.now());
  await run("INSERT INTO guest_sessions (token_hash, user_id, display_name, expires_at) VALUES (?, ?, ?, ?)",
    digest(token), user.id, user.displayName, expiresAt);
  res.status(201).json({ user, token, expiresAt });
});

router.post("/resolve", async (req, res) => {
  const row = await get("SELECT user_id, display_name, expires_at FROM guest_sessions WHERE token_hash = ? AND expires_at > ?",
    digest(req.body.token), Date.now());
  if (!row) return res.sendStatus(404);
  res.json({ user: { id: row.user_id, displayName: row.display_name }, expiresAt: row.expires_at });
});

router.post("/revoke", async (req, res) => {
  await run("DELETE FROM guest_sessions WHERE token_hash = ?", digest(req.body.token));
  res.sendStatus(204);
});

export default router;
