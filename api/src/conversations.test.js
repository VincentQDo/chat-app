import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { roomAccess } from "./room-access.js";

test("private socket joins use the session user for membership and fail closed if storage is unavailable", async () => {
  const roomId = randomUUID();
  const userId = randomUUID();
  const peer = { peer: { id: "peer" } };
  const lookup = async (guest, room) => {
    assert.equal(guest, userId);
    assert.equal(room, roomId);
    return peer;
  };
  assert.equal(await roomAccess(lookup, roomId, userId), peer);
  assert.equal(await roomAccess(async () => null, roomId, userId), null);
  await assert.rejects(roomAccess(async () => { throw new Error("unavailable"); }, roomId, userId), /unavailable/);
});

test("global chat and invalid room names do not need a membership lookup", async () => {
  const unexpectedLookup = () => assert.fail("Unexpected database request");
  assert.deepEqual(await roomAccess(unexpectedLookup, "global", "a-guest"), { peer: null });
  assert.equal(await roomAccess(unexpectedLookup, "some-room", "a-guest"), null);
});
