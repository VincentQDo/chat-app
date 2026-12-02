import db from "./database.js";

export function addMessage(payload) {
  const incomingMessage = payload.message ?? payload.content ?? "";
  const userId = payload.userId || null;
  const authorDisplayName = payload.authorDisplayName ?? null;
  // allow either chatId (old) or roomId (new client)
  const roomId = payload.roomId || null;
  const contentType = payload.contentType || "text";
  const createdAt = Number(payload.createdAt) || Date.now();
  const editedAt = payload.editedAt ? Number(payload.editedAt) : null;
  const isDeleted = payload.isDeleted ? 1 : 0;
  const status = payload.status || "sent"; // sent | delivered | read

  if (!userId) {
    console.error("Missing userId when inserting message");
    return Promise.resolve(0);
  }

  // generate a simple unique id if not provided
  const messageId = payload.messageId || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const sql = `
    INSERT INTO messages(messageId, roomId, userId, authorDisplayName, content, contentType, createdAt, editedAt, isDeleted)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  return new Promise((resolve) => {
    db.run(sql, [messageId, roomId, userId, authorDisplayName, incomingMessage, contentType, createdAt, editedAt, isDeleted], function (err) {
      if (err) {
        console.error("DB insert error:", err.message);
        resolve(0);
      } else {
        console.log("Message inserted", messageId);
        // Insert initial status row for the sender into message_status table
        const updatedAt = Date.now();
        const statusSql = `INSERT INTO message_status(messageId, userId, status, updatedAt)
          VALUES(?, ?, ?, ?)
          ON CONFLICT(messageId, userId) DO UPDATE SET status = excluded.status, updatedAt = excluded.updatedAt`;

        db.run(statusSql, [messageId, userId, status, updatedAt], async (statusErr) => {
          if (statusErr) {
            console.error("DB insert status error:", statusErr.message);
            resolve(0);
          } else {
            console.log(`Initial message status set for messageId ${messageId}, userId ${userId}`);
            try {
              const combined = await getMessageWithStatuses(messageId);
              resolve(combined);
            } catch (e) {
              console.error(e);
              resolve(0);
            }
          }
        });
      }
    });
  });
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
 * @param {string} messageId
 * @returns {Promise<Message|null>}
 */
function getMessageById(messageId) {
  return new Promise((resolve, reject) => {
    db.get("SELECT * FROM messages WHERE messageId = ?", [messageId], (err, row) => {
      if (err) {
        console.error(err);
        reject(err);
      } else {
        resolve(row ?? null);
      }
    });
  });
}

/**
 * Fetch a message and its associated message_status rows.
 * Returns a combined object matching the canonical Message shape with an
 * additional `statuses` array and a `status` field representing the sender's status.
 * @param {string} messageId
 * @returns {Promise<any|null>}
 */
async function getMessageWithStatuses(messageId) {
  const message = await getMessageById(messageId);
  if (!message) return null;

  return new Promise((resolve, reject) => {
    db.all(
      `SELECT userId, status, updatedAt FROM message_status WHERE messageId = ?`,
      [messageId],
      (err, rows) => {
        if (err) {
          console.error(err);
          reject(err);
        } else {
          const statuses = (/** @type {{userId: string, status: string, updatedAt: number}[]} */ rows || []);
          // determine sender status (status for the original userId)
          const senderStatusRow = statuses.find((s) => s.userId === message.userId);
          const combined = { ...message, statuses, status: senderStatusRow ? senderStatusRow.status : null };
          resolve(combined);
        }
      },
    );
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
