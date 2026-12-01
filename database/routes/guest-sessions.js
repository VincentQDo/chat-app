import { Router } from "express";
import { createGuestSession, resolveGuestSession, revokeGuestSession } from "../db/guest-sessions.js";

const router = Router();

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
