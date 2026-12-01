import { Router } from "express";
import { createGuestSession, resolveGuestSession, revokeGuestSession } from "../db/guest-sessions.js";

import db from "../db/database.js";
import { promisify } from "node:util";

const get = promisify(db.get.bind(db));
const router = Router();
const run = promisify(db.run.bind(db));
router.post("/presence", async (req, res) => {
  if (req.body.reset === true) {
    await run("UPDATE users SET isOnline = 0, lastSeen = ? WHERE isOnline = 1", Date.now());
  } else {
    const { id, online } = req.body;
    if (typeof id !== "string" || typeof online !== "boolean") return res.sendStatus(400);
    await run("UPDATE users SET isOnline = ?, lastSeen = ? WHERE userId = ?", Number(online), Date.now(), id);
  }
  res.sendStatus(204);
});

router.post("/receipt-preference", async (req, res) => {
  const { userId, enabled } = req.body;
  if (typeof userId !== "string" || (enabled !== undefined && typeof enabled !== "boolean")) return res.sendStatus(400);
  const row = enabled === undefined
    ? await get("SELECT sendReadReceipts FROM users WHERE userId = ?", userId)
    : await get("UPDATE users SET sendReadReceipts = ? WHERE userId = ? RETURNING sendReadReceipts", Number(enabled), userId);
  if (!row) return res.sendStatus(404);
  res.json({ enabled: Boolean(row.sendReadReceipts) });
});


router.post("/", async (req, res) => {
  const username = req.body?.username;
  if (typeof username !== "string" || !username.trim() || username.length > 40) {
    return res.sendStatus(400);
  }
  res.status(201).json(await createGuestSession(username.trim()));
});

router.post("/resolve", async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== "string" || !token) return res.sendStatus(400);
  const session = await resolveGuestSession(token);
  if (!session) return res.sendStatus(404);
  res.json(session);
});

router.post("/revoke", async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== "string" || !token) return res.sendStatus(400);
  await revokeGuestSession(token);
  res.sendStatus(204);
});

export default router;
