import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createPresence } from "./presence.js";

test("only the final disconnect goes offline and a reconnect cancels the grace period", async () => {
  const transitions = [];
  const presence = createPresence(async (_, online) => transitions.push(online), async () => {}, 5);
  const guest = { id: "guest", displayName: "Reader" };
  const first = presence.connect(guest);
  const second = presence.connect(guest);
  first();
  second();
  const third = presence.connect(guest);
  await wait(15);
  assert.deepEqual(transitions, [true]);
  assert.equal(presence.online(guest.id), true);
  third();
  await wait(15);
  assert.equal(presence.online(guest.id), false);
  assert.deepEqual(transitions, [true, false]);
});
