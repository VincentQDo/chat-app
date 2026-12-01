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

test("a reconnect supersedes an offline write awaiting retry", async () => {
  const published = [];
  let failed;
  const failure = new Promise(resolve => { failed = resolve; });
  const presence = createPresence(async (_, online) => {
    if (!online) { failed(); throw new Error("temporary outage"); }
  }, async (_, online) => published.push(online), 1, 5);
  const user = { id: "guest" };
  presence.connect(user)();
  await failure;
  presence.connect(user);
  await wait(30);
  assert.deepEqual(published, [true, true]);
});
