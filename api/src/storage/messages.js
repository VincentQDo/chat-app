import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import db from "./database.js";

const run = promisify(db.run.bind(db));

export async function addMessage({
  messageId = randomUUID(), roomId, userId, authorDisplayName = null, content,
  contentType = "text", createdAt = Date.now(), status = "sent",
}) {
  const updatedAt = Date.now();
  await run(`INSERT INTO message_with_sender_status
    (messageId, roomId, userId, authorDisplayName, content, contentType, createdAt, editedAt, isDeleted, status, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)`,
    messageId, roomId, userId, authorDisplayName, content, contentType, createdAt, status, updatedAt);
  return {
    messageId, roomId, userId, authorDisplayName, content, contentType, createdAt,
    editedAt: null, isDeleted: 0, status, statuses: [{ userId, status, updatedAt }],
  };
}

function parseHistoryPage(limit, offset, cursor) {
  function decimal(value, maximum, minimum) {
    if ((typeof value !== "string" && typeof value !== "number") || !/^\d+$/.test(String(value))) {
      throw Object.assign(new Error("Expected a decimal integer"), { status: 400 });
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
      throw Object.assign(new Error("History parameter out of range"), { status: 400 });
    }
    return parsed;
  }

  const page = { limit: decimal(limit, 100, 1), offset: decimal(offset, Number.MAX_SAFE_INTEGER, 0), edge: null };
  if (cursor !== undefined) {
    const match = typeof cursor === "string" && /^(before|after):(\d{1,16}):([^\r\n]{1,128})$/.exec(cursor);
    if (!match) throw Object.assign(new Error("Invalid history cursor"), { status: 400 });
    page.edge = { newer: match[1] === "after", time: decimal(match[2], Number.MAX_SAFE_INTEGER, 0), id: match[3] };
  }
  return page;
}

export async function getAllMessages(limit = 100, offset = 0, roomId = null, cursor, viewerId = null) {
  const page = parseHistoryPage(limit, offset, cursor);
  return new Promise((resolve, reject) => {
    const params = [roomId];
    let sql = "SELECT * FROM messages WHERE roomId = ?";
    let direction = "DESC";
    if (page.edge) {
      sql += " AND ";
      sql += page.edge.newer ? "(createdAt, messageId) > (?, ?)" : "(createdAt, messageId) < (?, ?)";
      params.push(page.edge.time, page.edge.id);
      if (page.edge.newer) direction = "ASC";
    }
    sql += ` ORDER BY createdAt ${direction}, messageId ${direction} LIMIT ? OFFSET ?`;
    params.push(page.limit, page.offset);

    db.all(sql, params, (err, rows) => {
      if (err) {
        console.error(err);
        reject(err);
        return;
      }

      const msgs = rows || [];
      if (msgs.length === 0) {
        resolve([]);
        return;
      }

      // Batch fetch all statuses for the returned messages in one query
      const messageIds = msgs.map((r) => r.messageId);
      const placeholders = messageIds.map(() => "?").join(",");
      const statusSql = `SELECT s.messageId, s.userId, s.status, s.updatedAt, u.displayName FROM message_status s JOIN messages m ON m.messageId = s.messageId
        LEFT JOIN users u ON u.userId = s.userId
        WHERE s.messageId IN (${placeholders}) AND (m.userId = ? OR s.userId = ?)`;

      db.all(statusSql, [...messageIds, viewerId, viewerId], (statusErr, statusRows) => {
        if (statusErr) {
          console.error("Failed to fetch message statuses:", statusErr);
          // Fallback: return raw message rows
          resolve(msgs);
          return;
        }

        // Group statuses by messageId
        const statusMap = new Map();
        for (const s of statusRows || []) {
          if (!statusMap.has(s.messageId)) statusMap.set(s.messageId, []);
          statusMap.get(s.messageId).push({ userId: s.userId, displayName: s.displayName, status: s.status, updatedAt: s.updatedAt });
        }

        // Combine
        const combined = msgs.map((m) => {
          const statuses = statusMap.get(m.messageId) || [];
          const senderStatusRow = statuses.find((s) => s.userId === m.userId);
          return { ...m, statuses, status: senderStatusRow ? senderStatusRow.status : null };
        });

        resolve(combined);
      });
    });
  });
}

/**
 * Insert or update the status of a message for a user.
 * @param {MessageStatus[]} statuses
 * @param {string | null} roomId
 * @returns {Promise<MessageStatus[]>} The saved receipts for existing messages.
 */
export function markMessagesAsReadPrepared(statuses, roomId = null) {
  const updatedAt = Date.now();
  if (statuses.length === 0) return Promise.resolve([]);

  const rows = statuses.map(() => "(?, ?, ?)").join(", ");
  const values = statuses.flatMap(({ messageId, userId, status }) => [messageId, userId, status]);
  const sql = `
    WITH receipts (messageId, userId, status) AS (VALUES ${rows})
    INSERT INTO message_status (messageId, userId, status, updatedAt)
    SELECT receipts.messageId, receipts.userId, receipts.status, ?
    FROM receipts JOIN messages ON messages.messageId = receipts.messageId
    WHERE messages.roomId = ?
      AND EXISTS (SELECT 1 FROM users WHERE users.userId = receipts.userId AND users.sendReadReceipts = 1)
      AND (messages.roomId = 'global' OR EXISTS (
        SELECT 1 FROM room_members AS member
        WHERE member.roomId = messages.roomId AND member.userId = receipts.userId
      ))
    ON CONFLICT(messageId, userId) DO UPDATE
    SET status = excluded.status, updatedAt = excluded.updatedAt
    RETURNING messageId, userId, status, updatedAt,
      (SELECT userId FROM messages WHERE messages.messageId = message_status.messageId) AS authorId
  `;
  return new Promise((resolve, reject) => {
    db.all(sql, [...values, updatedAt, roomId ?? "global"], (error, saved) => {
      if (error) reject(error);
      else resolve(saved);
    });
  });
}
