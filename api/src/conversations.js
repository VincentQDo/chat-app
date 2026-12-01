import { withAuthorPresence } from "./roster.js";
import { historyQuery } from "./history.js";
import { Router } from "express";
import { asyncHandler } from "./auth/http.js";

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const userQuery = (userId) => new URLSearchParams({ userId }).toString();

// null denies access; the global room derives its roster from connected sockets.
export async function roomAccess(databaseRequest, roomId, userId) {
  if (roomId === "global") return { peer: null };
  if (!uuidPattern.test(roomId)) return null;
  const response = await databaseRequest(`/conversations/${roomId}?${userQuery(userId)}`);
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new Error("Conversation membership unavailable");
  }
  return response.json();
}

async function sendConversationResponse(response, res) {
  if (response.ok) return res.status(response.status).json(await response.json());
  await response.body?.cancel();
  if (response.status === 400) return res.status(400).json({ error: "Choose another guest's ID." });
  if (response.status === 404) return res.status(404).json({ error: "Guest or conversation unavailable." });
  throw new Error("Conversation storage unavailable");
}

export function conversationsRouter(databaseRequest, notifyParticipants) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/", asyncHandler(async (_req, res) => {
    const { id } = res.locals.session.user;
    const response = await databaseRequest(`/conversations?${userQuery(id)}`);
    await sendConversationResponse(response, res);
  }));

  router.post("/", asyncHandler(async (req, res) => {
    const { id: userId } = res.locals.session.user;
    const recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId.trim() : "";
    if (!uuidPattern.test(recipientId) || recipientId === userId) {
      return res.status(400).json({ error: "Choose another guest's ID." });
    }
    const response = await databaseRequest("/conversations", {
      method: "POST", body: { userId, recipientId },
    });
    await sendConversationResponse(response, res);
    if (response.status === 201) notifyParticipants(userId, recipientId);
  }));

  router.get("/:roomId/messages", asyncHandler(async (req, res) => {
    const { roomId } = req.params;
    if (!uuidPattern.test(roomId)) return res.sendStatus(404);
    const { id } = res.locals.session.user;
    const response = await databaseRequest(`/conversations/${roomId}/messages?${historyQuery(req.query, { userId: id })}`);
    if (response.ok) return res.json((await response.json()).map(withAuthorPresence));
    await sendConversationResponse(response, res);
  }));

  return router;
}
