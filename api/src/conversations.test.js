import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { roomAccess } from "./conversations.js";

test("private socket joins use the session user for membership and fail closed if storage is unavailable", async () => {
  const roomId = randomUUID();
  const userId = randomUUID();
  const path = `/conversations/${roomId}?userId=${userId}`;
  function lookup(status) {
    return async (requestedPath) => {
      assert.equal(requestedPath, path);
      return new Response(status === 200 ? JSON.stringify({ peer: { id: "peer" } }) : null, { status });
    };
  }
  assert.deepEqual(await roomAccess(lookup(200), roomId, userId), { peer: { id: "peer" } });
  assert.equal(await roomAccess(lookup(404), roomId, userId), null);
  await assert.rejects(roomAccess(lookup(503), roomId, userId), /membership unavailable/);
});

test("global chat and invalid room names do not need a membership lookup", async () => {
  const unexpectedLookup = () => assert.fail("Unexpected database request");
  assert.deepEqual(await roomAccess(unexpectedLookup, "global", "a-guest"), { peer: null });
  assert.equal(await roomAccess(unexpectedLookup, "some-room", "a-guest"), null);
});
