import { test } from "node:test";
import assert from "node:assert/strict";
import { deliverReads } from "./receipt-delivery.js";

test("a reader's batch reaches each author only for their own messages", () => {
  const payloads = new Map();
  const io = { to: channel => ({ emit: (_name, event) => payloads.set(channel, event.success.statuses) }) };
  const rows = ["a", "b"].map(authorId => ({ authorId, userId: "reader", messageId: authorId + "-post", status: "read" }));
  const saved = deliverReads(io, "global", { id: "reader", displayName: "Reader" }, rows);
  assert.deepEqual([...payloads.keys()].sort(), ["guest:a", "guest:b", "guest:reader"]);
  assert.equal(payloads.get("guest:a")[0].messageId, "a-post");
  assert.equal(payloads.get("guest:a").length, 1);
  assert.deepEqual(payloads.get("guest:reader"), saved);
});
