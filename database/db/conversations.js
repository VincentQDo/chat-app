import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import db from "./database.js";

const get = promisify(db.get.bind(db));
const all = promisify(db.all.bind(db));

const memberConversations = `
  SELECT room.roomId, peer.userId AS peerId, peer.displayName
  FROM room_members AS mine
  JOIN direct_conversations AS dm ON dm.roomId = mine.roomId
  JOIN rooms AS room ON room.roomId = mine.roomId AND room.isDeleted = FALSE
  JOIN room_members AS other ON other.roomId = mine.roomId AND other.userId <> mine.userId
  JOIN users AS peer ON peer.userId = other.userId
  WHERE mine.userId = ?`;

function asConversation(row) {
  return { roomId: row.roomId, peer: { id: row.peerId, displayName: row.displayName } };
}

export async function listConversations(userId) {
  const rows = await all(memberConversations + " ORDER BY room.updatedAt DESC, room.roomId", userId);
  return rows.map(asConversation);
}

export async function getConversation(userId, roomId) {
  const row = await get(memberConversations + " AND room.roomId = ?", userId, roomId);
  return row ? asConversation(row) : null;
}

export async function openConversation(userId, recipientId) {
  const [first, second] = [userId, recipientId].sort();
  const now = Date.now();
  const inserted = await get(`
    INSERT INTO direct_conversations (roomId, firstUserId, secondUserId)
    SELECT ?, first.user_id, second.user_id
    FROM guest_sessions AS first CROSS JOIN guest_sessions AS second
    WHERE first.user_id = ? AND second.user_id = ?
      AND first.expires_at > ? AND second.expires_at > ?
    ON CONFLICT(firstUserId, secondUserId) DO NOTHING
    RETURNING roomId`, randomUUID(), first, second, now, now);

  const row = await get(memberConversations + " AND peer.userId = ?", userId, recipientId);
  return row ? { conversation: asConversation(row), created: Boolean(inserted) } : null;
}
