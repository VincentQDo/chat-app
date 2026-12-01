import express from "express";
import { addMessage, deleteMessage, editMessage, getAllMessages, markMessagesAsReadPrepared } from "../db/database.js";

const router = express.Router();

router.get("/", async (req, res) => {
  console.log("[INFO] Getting all messages");
  const { limit, offset, roomId } = req.query;
  if (roomId !== undefined && roomId !== "global") return res.sendStatus(404);
  const data = await getAllMessages(limit, offset, "global", req.query.cursor, req.query.userId);
  res.json(data);
});

router.post("/", async (req, res) => {
  const data = await addMessage(req.body);
  if (!data) return res.status(500).json({ error: "Failed to save message" });
  res.json(data);
});

router.patch("/:messageId/content", async (req, res) => {
  const { messageId  } = req.params;
  const { newContent  } = req.body;
  if (!messageId) {
    res.status(400).json({ error: "messageId is required" });
    return;
  }
  // If newContent is provided, update content; otherwise only update status
  if (typeof newContent === "string") {
    const data = await editMessage(messageId, newContent);
    res.json(data);
  } else {
    res.status(400).json({ error: "nothing to update" });
  }
});

router.patch("/status", async (req, res) => {
  const { statuses, roomId = null } = req.body ?? {};
  if (
    !Array.isArray(statuses) || !statuses.length || statuses.length > 200 ||
    !statuses.every((item) => typeof item?.messageId === "string" &&
      typeof item.userId === "string" && ["sent", "delivered", "read"].includes(item.status)) ||
    (roomId !== null && typeof roomId !== "string")
  ) return res.status(400).json({ error: "Invalid request" });

  res.json(await markMessagesAsReadPrepared(statuses, roomId));
});

router.delete("/", async (req, res) => {
  const data = await deleteMessage(req.body.messageId);
  res.json(data);
});

export default router;
