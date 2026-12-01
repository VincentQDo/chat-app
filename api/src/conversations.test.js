import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { canJoinRoom } from "./conversations.js";

test("private socket joins use the session user for membership and fail closed if storage is unavailable", async () => {
  const roomId = randomUUID();
  const userId = randomUUID();
  const path = `/conversations/${roomId}?userId=${userId}`;
  function lookup(status) {
    return async (requestedPath) => {
      assert.equal(requestedPath, path);
      return new Response(null, { status });
    };
  }
  assert.equal(await canJoinRoom(lookup(200), roomId, userId), true);
  assert.equal(await canJoinRoom(lookup(404), roomId, userId), false);
  await assert.rejects(canJoinRoom(lookup(503), roomId, userId), /membership unavailable/);
});

test("global chat and invalid room names do not need a membership lookup", async () => {
  const unexpectedLookup = () => assert.fail("Unexpected database request");
  assert.equal(await canJoinRoom(unexpectedLookup, "global", "a-guest"), true);
  assert.equal(await canJoinRoom(unexpectedLookup, "some-room", "a-guest"), false);
});
