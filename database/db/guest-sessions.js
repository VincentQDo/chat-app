import { createHash, randomBytes, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import db from "./database.js";

const run = promisify(db.run.bind(db));
const get = promisify(db.get.bind(db));
const sessionLifetimeMs = 90 * 24 * 60 * 60 * 1000;

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createGuestSession(displayName) {
  const user = { id: randomUUID(), displayName };
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + sessionLifetimeMs;

  await run("DELETE FROM guest_sessions WHERE expires_at <= ?", now);
  await run(
    "INSERT INTO guest_sessions (token_hash, user_id, display_name, expires_at) VALUES (?, ?, ?, ?)",
    tokenHash(token), user.id, user.displayName, expiresAt,
  );
  return { user, token, expiresAt };
}

export async function resolveGuestSession(token) {
  const row = await get(
    "SELECT user_id, display_name, expires_at FROM guest_sessions WHERE token_hash = ? AND expires_at > ?",
    tokenHash(token), Date.now(),
  );
  if (!row) return null;
  return { user: { id: row.user_id, displayName: row.display_name }, expiresAt: row.expires_at };
}

export async function revokeGuestSession(token) {
  await run("DELETE FROM guest_sessions WHERE token_hash = ?", tokenHash(token));
}
