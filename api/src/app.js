import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { Server } from "socket.io";
import { createAuthProvider } from "./auth/provider.js";
import { asyncHandler, authRouter, requireSession } from "./auth/http.js";
import { canJoinRoom, conversationsRouter } from "./conversations.js";
import { socketSessions } from "./auth/socket.js";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const provider = createAuthProvider({
  name: process.env.AUTH_PROVIDER,
  databaseRequest,
  environment: process.env.NODE_ENV,
  host,
});
const apiKey = process.env.API_KEY;
if (!apiKey) throw new Error("API_KEY is required and must match the database service.");

const databaseUrl = process.env.DB_URL || "http://localhost:8000";
const origin = (process.env.CLIENT_ORIGIN || "http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map((value) => value.trim());
const app = express();
const server = createServer(app);
const io = new Server(server, { cors: { origin } });
const endSessions = socketSessions(io, provider);

function databaseRequest(path, { method = "GET", body } = {}) {
  return fetch(new URL(path, databaseUrl), {
    method,
    headers: { "Content-Type": "application/json", "x-api-key": apiKey },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
}

app.use(cors({ origin }));
app.use(express.json());
app.get("/health", async (_req, res) => {
  try {
    const response = await databaseRequest("/health");
    await response.body?.cancel();
    res.sendStatus(response.ok ? 200 : 503);
  } catch {
    res.sendStatus(503);
  }
});
app.use("/auth", authRouter(provider, endSessions));
const guestChannel = (userId) => `guest:${userId}`;
app.use("/conversations", requireSession(provider), conversationsRouter(databaseRequest, (senderId, recipientId) => {
  io.to([guestChannel(senderId), guestChannel(recipientId)]).emit("conversations:changed");
}));

app.get("/globalmessages", requireSession(provider), asyncHandler(async (_req, res) => {
  const response = await databaseRequest("/messages?roomId=global");
  if (!response.ok) throw new Error("Failed to fetch history");
  const messages = await response.json();
  res.json(messages.sort((a, b) => a.createdAt - b.createdAt));
}));

app.use((error, _req, res, _next) => {
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: "Invalid request" });
  }
  console.error("[api] HTTP request failed", error.message);
  res.status(503).json({ error: "Service unavailable" });
});

function requestedRoom(data) {
  const roomId = data?.roomId ?? "global";
  return typeof roomId === "string" && roomId.length > 0 && roomId.length <= 128
    ? roomId : null;
}

const chatChannel = (roomId) => `chat:${roomId}`;
const typingSockets = new Map();

io.on("connection", (socket) => {
  const { user } = socket.data.session;
  socket.join(guestChannel(user.id));
  const typingRooms = new Set();
  const typingKey = (roomId) => JSON.stringify([roomId, user.id]);
  const typing = (roomId) => ({ userId: user.id, displayName: user.displayName, roomId });

  function stopTyping(roomId) {
    if (!typingRooms.delete(roomId)) return;
    const key = typingKey(roomId);
    const active = typingSockets.get(key);
    active.delete(socket.id);
    if (active.size) return;
    typingSockets.delete(key);
    socket.to(chatChannel(roomId)).emit("typing:stop", typing(roomId));
  }

  function broadcastPresence(event) {
    io.emit(event, { error: null, message: { users: io.sockets.sockets.size } });
  }

  broadcastPresence("userConnected");

  socket.on("join:room", async (data, ack) => {
    const roomId = requestedRoom(data);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!roomId) return reply({ error: "Invalid chat room" });
    try {
      if (!await canJoinRoom(databaseRequest, roomId, user.id)) {
        return reply({ error: "Chat room unavailable" });
      }
      await socket.join(chatChannel(roomId));
      reply({ error: null });
    } catch {
      reply({ error: "Could not join the chat" });
    }
  });

  socket.on("leave:room", (data) => {
    const roomId = requestedRoom(data);
    if (!roomId) return;
    stopTyping(roomId);
    socket.leave(chatChannel(roomId));
  });

  socket.on("typing:start", (data) => {
    const roomId = requestedRoom(data);
    if (!roomId || !socket.rooms.has(chatChannel(roomId))) return;
    const key = typingKey(roomId);
    const active = typingSockets.get(key) ?? new Set();
    if (!active.size) socket.to(chatChannel(roomId)).emit("typing:start", typing(roomId));
    active.add(socket.id);
    typingRooms.add(roomId);
    typingSockets.set(key, active);
  });

  socket.on("typing:stop", (data) => stopTyping(requestedRoom(data)));

  socket.on("read", async (data) => {
    const roomId = requestedRoom(data);
    if (!roomId || !socket.rooms.has(chatChannel(roomId)) || !Array.isArray(data?.statuses)) return;
    const ids = [...new Set(data.statuses.slice(0, 100).map((status) => status?.messageId))];
    const statuses = ids
      .filter((id) => typeof id === "string" && id.length > 0 && id.length <= 128)
      .map((id) => ({ messageId: id, userId: user.id, status: "read" }));
    if (!statuses.length) return;

    try {
      const response = await databaseRequest("/messages/status", {
        method: "PATCH",
        body: { statuses, roomId },
      });
      if (!response.ok) throw new Error("Failed to save receipts");
      const saved = await response.json();
      io.to(chatChannel(roomId)).emit("read", { roomId, success: { statuses: saved } });
    } catch (error) {
      console.error("[api] Read receipt failed", error.message);
    }
  });

  socket.on("message", async (data, ack) => {
    const reply = typeof ack === "function" ? ack : () => {};
    const roomId = requestedRoom(data);
    const content = data?.content;
    if (!roomId || !socket.rooms.has(chatChannel(roomId))) {
      return reply({ error: "Join the chat before sending a message" });
    }
    if (typeof content !== "string" || !content.trim() || content.length > 2000) {
      return reply({ error: "Messages must contain between 1 and 2,000 characters" });
    }

    stopTyping(roomId);
    try {
      const response = await databaseRequest("/messages", {
        method: "POST",
        body: {
          messageId: randomUUID(),
          userId: user.id,
          authorDisplayName: user.displayName,
          roomId,
          content,
          contentType: "text",
          createdAt: Date.now(),
          status: "delivered",
        },
      });
      if (!response.ok) throw new Error("Failed to save message");
      const message = await response.json();
      const result = { roomId, error: null, message };
      socket.to(chatChannel(roomId)).emit("message", result);
      reply(result);
      socket.emit("delivered", {
        roomId,
        success: { statuses: message.statuses.map((status) => ({ ...status, messageId: message.messageId })) },
      });
    } catch (error) {
      console.error("[api] Message failed", error.message);
      reply({ error: "Could not save the message" });
    }
  });

  socket.on("disconnect", () => {
    for (const roomId of typingRooms) stopTyping(roomId);
    broadcastPresence("userDisconnected");
  });

  socket.on("error", (error) => console.error("[api] Socket error", error.message));
});

server.listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
