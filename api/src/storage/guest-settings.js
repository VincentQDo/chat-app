import { promisify } from "node:util";
import db from "./database.js";

const run = promisify(db.run.bind(db));
const get = promisify(db.get.bind(db));

export function setOnline(id, online) {
  return run("UPDATE users SET isOnline = ?, lastSeen = ? WHERE userId = ?", Number(online), Date.now(), id);
}

export function resetPresence() {
  return run("UPDATE users SET isOnline = 0, lastSeen = ? WHERE isOnline = 1", Date.now());
}

export async function receiptPreference(userId, enabled) {
  const row = enabled === undefined
    ? await get("SELECT sendReadReceipts FROM users WHERE userId = ?", userId)
    : await get("UPDATE users SET sendReadReceipts = ? WHERE userId = ? RETURNING sendReadReceipts", Number(enabled), userId);
  if (!row) throw new Error("Guest preference unavailable");
  return { enabled: Boolean(row.sendReadReceipts) };
}
