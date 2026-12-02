import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import sqlite from "sqlite3";
import { MigrationManager } from "../src/storage/migration-manager.js";

for (const foreignKeys of [0, 1]) {
  test(`upgrade preserves accounts, rooms, messages and guests with foreign_keys=${foreignKeys}`, async (t) => {
    const db = new sqlite.Database(":memory:");
    const exec = promisify(db.exec.bind(db));
    const get = promisify(db.get.bind(db));
    const all = promisify(db.all.bind(db));
    t.after(() => promisify(db.close.bind(db))());
    const manager = new MigrationManager(db);
    await manager.initialize();
    const migrations = manager.getAvailableMigrations();
    const upgrade = migrations.find(m => m.version === "20261202_direct_conversations");
    for (const migration of migrations.slice(0, migrations.indexOf(upgrade))) await manager.applyMigration(migration);
    await exec(`PRAGMA foreign_keys = ${foreignKeys};
      INSERT INTO users (userId, email, displayName, createdAt, updatedAt) VALUES ('account', 'a@example.com', 'A', 1, 1);
      INSERT INTO rooms (roomId, name, createdBy, createdAt, updatedAt) VALUES ('old', 'Old', 'account', 1, 1);
      INSERT INTO room_members (roomId, userId, joinedAt) VALUES ('old', 'account', 1);
      INSERT INTO messages (messageId, roomId, userId, content, contentType, createdAt)
        VALUES ('existing', 'old', 'account', 'preserved', 'text', 1);
      INSERT INTO message_status (messageId, userId, status, updatedAt) VALUES ('existing', 'account', 'read', 1);
      INSERT INTO guest_sessions VALUES ('hash', 'guest', char(0) || 'G', 9999999999999);`);
    await manager.applyMigration(upgrade);
    assert.equal((await get('PRAGMA foreign_keys')).foreign_keys, foreignKeys);
    assert.deepEqual(await all('PRAGMA foreign_key_check'), []);
    for (const table of ['rooms', 'room_members', 'messages', 'message_status', 'guest_sessions']) {
      assert.equal((await get(`SELECT count(*) AS count FROM ${table}`)).count, 1, table);
    }
    assert.equal((await get("SELECT email FROM users WHERE userId = 'account'")).email, 'a@example.com');
    assert.equal((await get("SELECT createdBy FROM rooms WHERE roomId = 'old'")).createdBy, 'account');
    assert.equal((await get("SELECT hex(displayName) AS name FROM users WHERE userId = 'guest'")).name, '0047');
    await assert.rejects(exec("INSERT INTO users (userId, displayName, createdAt, updatedAt) VALUES ('bad', 'B', 1, 1)"), /constraint/i);
  });
}

test("opening a pair concurrently creates one private room with two durable members", async (t) => {
  process.env.DB_DIR = await mkdtemp(path.join(tmpdir(), "banterbox-dm-"));
  const { default: db, initializeDatabase } = await import("../src/storage/database.js");
  const { getAllMessages, addMessage, markMessagesAsReadPrepared } = await import("../src/storage/messages.js");
  const { createGuestSession, revokeGuestSession } = await import("../src/storage/guest-sessions.js");
  const { openConversation, getConversation, listConversations } = await import("../src/storage/conversations.js");
  t.after(async () => {
    await promisify(db.close.bind(db))();
    await rm(process.env.DB_DIR, { recursive: true, force: true });
  });
  await initializeDatabase();
  await promisify(db.exec.bind(db))("PRAGMA foreign_keys = ON");
  const [alice, bob, outsider] = await Promise.all(["Alice", "Bob", "Bob"].map(createGuestSession));
  const [a, b, c] = [alice, bob, outsider].map(session => session.user.id);
  const results = await Promise.all([openConversation(a, b), openConversation(b, a), openConversation(a, b)]);
  assert.equal(results.filter(result => result.created).length, 1);
  const { roomId } = results[0].conversation;
  assert.ok(results.every(result => result.conversation.roomId === roomId));
  assert.deepEqual(await listConversations(a), [{ roomId, peer: bob.user }]);
  assert.deepEqual(await listConversations(b), [{ roomId, peer: alice.user }]);
  assert.equal(await getConversation(c, roomId), null);
  assert.equal(await openConversation(a, randomUUID()), null);
  // The second insert fails its status constraint. The first insert must roll back.
  const rejectedId = randomUUID();
  await assert.rejects(addMessage({ userId: a, roomId, messageId: rejectedId, content: "discard", status: "invalid" }),
    /SQLITE_CONSTRAINT/);
  const get = promisify(db.get.bind(db));
  assert.equal(await get("SELECT messageId FROM messages WHERE messageId = ?", rejectedId), undefined);
  assert.equal(await get("SELECT messageId FROM message_status WHERE messageId = ?", rejectedId), undefined);
  const messageId = randomUUID();
  assert.ok(await addMessage({ userId: a, roomId, messageId, content: "DM" }));
  assert.deepEqual(await markMessagesAsReadPrepared([{ messageId, userId: c, status: "read" }], roomId), []);
  // Both directions must use the ID tiebreaker even if every timestamp is identical.
  const write = promisify(db.run.bind(db));
  for (const id of ["page-a", "page-b", "page-c"]) {
    await write("INSERT INTO messages(messageId, roomId, userId, content, createdAt) VALUES (?, ?, ?, ?, ?)",
      id, roomId, a, id, 100);
  }
  const page = await getAllMessages(2, 0, roomId, "after:100:page-a");
  assert.deepEqual(page.map(row => row.messageId), ["page-b", "page-c"]);
  assert.deepEqual((await getAllMessages(2, 0, roomId, "before:100:page-c")).map(row => row.messageId), ["page-b", "page-a"]);
  await assert.rejects(getAllMessages(1, 0, roomId, "invalid"));
  await assert.rejects(getAllMessages("1e2", 0, roomId));
  await assert.rejects(getAllMessages(-1, 0, roomId));
  const plan = await promisify(db.all.bind(db))(
    "EXPLAIN QUERY PLAN SELECT messageId FROM messages WHERE roomId = ? AND (createdAt, messageId) < (?, ?) ORDER BY createdAt DESC, messageId DESC LIMIT 100",
    roomId, 100, "page-c");
  assert.ok(plan.some(row => row.detail.includes("idx_messages_room_cursor")));
  await revokeGuestSession(bob.token);
  assert.equal(await openConversation(c, b), null);
  assert.equal((await openConversation(a, b)).conversation.roomId, roomId);
  await revokeGuestSession(outsider.token);
  assert.deepEqual(await listConversations(a), [{ roomId, peer: bob.user }]);
  assert.equal(await openConversation(a, c), null);
});
