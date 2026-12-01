import { test } from "node:test";
import assert from "node:assert/strict";
import { rosterId, rosterSnapshot, withAuthorPresence } from "./roster.js";

test("silent guests use room-specific aliases and multiple tabs occupy one roster slot", () => {
  const guest = { id: "private-dm-address", displayName: "Guest" };
  const socket = { data: { session: { user: guest } } };
  const io = { sockets: { adapter: { rooms: new Map([["chat:global", ["a", "b"]]]) }, sockets: new Map([["a", socket], ["b", socket]]) } };
  const members = rosterSnapshot(io, "chat:global", "global", null, { online: () => true });
  assert.equal(members.length, 1);
  assert.ok(!JSON.stringify(members).includes(guest.id));
  assert.notEqual(members[0].id, rosterId("another-room", guest.id));
  assert.equal(withAuthorPresence({ roomId: "global", userId: guest.id }).authorPresenceId, members[0].id);
});
