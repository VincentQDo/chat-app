// Run inside the deployed UI pod so the check uses the same private API and transport.
import assert from "node:assert/strict";
import { once } from "node:events";
import { io } from "socket.io-client";

const origin = process.env.CHAT_API_URL;
async function post(path, data, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(new URL(path, origin), {
    method: "POST", headers, body: JSON.stringify(data), signal: AbortSignal.timeout(10000)
  });
  assert.equal(response.status, 201);
  return response.json();
}

const author = await post("/auth/guest", { username: "Persistence check" });
const peer = await post("/auth/guest", { username: "Persistence peer" });
const { roomId } = await post("/conversations", { recipientId: peer.user.id }, author.token);
const socket = io(origin, { auth: { token: author.token }, reconnection: false, autoConnect: false });
try {
  const connected = once(socket, "connect", { signal: AbortSignal.timeout(10000) });
  socket.connect();
  await connected;
  const joined = await socket.timeout(5000).emitWithAck("join:room", { roomId });
  assert.equal(joined.error, null);
  const sent = await socket.timeout(5000).emitWithAck("message", { roomId, content: "Persistent message" });
  assert.equal(sent.error, null);
  process.stdout.write(JSON.stringify({ token: peer.token, roomId, messageId: sent.message.messageId }));
} finally {
  socket.disconnect();
}
