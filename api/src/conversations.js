import { getConversation, listConversations, openConversation } from "./storage/conversations.js";
import { roomHistory } from "./history.js";
import { isRoomId } from "./room-access.js";
import { Router } from "express";
import { asyncHandler } from "./auth/http.js";

export function conversationsRouter(notifyParticipants) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/", asyncHandler(async (_req, res) => {
    const { id } = res.locals.session.user;
    res.json(await listConversations(id));
  }));

  router.post("/", asyncHandler(async (req, res) => {
    const { id: userId } = res.locals.session.user;
    const recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId.trim() : "";
    if (!isRoomId(recipientId) || recipientId === userId) {
      return res.status(400).json({ error: "Choose another guest's ID." });
    }
    const result = await openConversation(userId, recipientId);
    if (!result) return res.status(404).json({ error: "Guest or conversation unavailable." });
    if (result.created) notifyParticipants(userId, recipientId);
    res.status(result.created ? 201 : 200).json(result.conversation);
  }));

  router.get("/:roomId/messages", asyncHandler(async (req, res) => {
    const { roomId } = req.params;
    if (!isRoomId(roomId)) return res.sendStatus(404);
    const { id } = res.locals.session.user;
    if (!await getConversation(id, roomId)) return res.sendStatus(404);
    res.json(await roomHistory(roomId, id, req.query));
  }));

  return router;
}
