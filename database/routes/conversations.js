import { Router } from "express";
import { getConversation, listConversations, openConversation } from "../db/conversations.js";
import { getAllMessages } from "../db/database.js";

const router = Router();

router.get("/", async (req, res) => {
  if (typeof req.query.userId !== "string" || !req.query.userId) return res.sendStatus(400);
  res.json(await listConversations(req.query.userId));
});

router.post("/", async (req, res) => {
  const { userId, recipientId } = req.body ?? {};
  if (typeof userId !== "string" || !userId || typeof recipientId !== "string" ||
      !recipientId || userId === recipientId) return res.sendStatus(400);

  const result = await openConversation(userId, recipientId);
  if (!result) return res.sendStatus(404);
  res.status(result.created ? 201 : 200).json(result.conversation);
});

router.use("/:roomId", async (req, res, next) => {
  if (typeof req.query.userId !== "string" || !req.query.userId) return res.sendStatus(400);
  const conversation = await getConversation(req.query.userId, req.params.roomId);
  if (!conversation) return res.sendStatus(404);
  res.locals.conversation = conversation;
  next();
});

router.get("/:roomId", (_req, res) => res.json(res.locals.conversation));

router.get("/:roomId/messages", async (req, res) => {
  const history = await getAllMessages(req.query.limit, undefined, res.locals.conversation.roomId, req.query.cursor, req.query.userId);
  res.json(req.query.cursor?.startsWith("after:") ? history : history.reverse());
});

export default router;
