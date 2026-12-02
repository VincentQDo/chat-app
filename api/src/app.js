import { rosterId, rosterSnapshot, withAuthorPresence } from "./roster.js";
import { historyQuery } from "./history.js";
import express from "express";
import { retryPresence } from "./presence-sync.js";
import { createPresence } from "./presence.js";
import cors from "cors";
import { createServer } from "node:http";
import { chatChannel, roomCommands, RoomCommandError } from "./room-commands.js";
import { Server } from "socket.io";
import { createAuthProvider } from "./auth/provider.js";
import { asyncHandler, authRouter, bearerToken, requireSession } from "./auth/http.js";
import { roomAccess, conversationsRouter } from "./conversations.js";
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

app.get("/globalmessages", requireSession(provider), asyncHandler(async (req, res) => {
  const query = historyQuery(req.query, { roomId: "global", userId: res.locals.session.user.id });
  const response = await databaseRequest("/messages?" + query);
  if (response.status === 400) return res.sendStatus(400);
  if (!response.ok) throw new Error("Failed to fetch history");
  const messages = (await response.json()).map(withAuthorPresence);
  res.json(String(req.query.cursor).startsWith("after:") ? messages : messages.reverse());
}));

function membersForRoom(roomId, user, access) {
  const participants = access.peer ? [user, access.peer] : null;
  return rosterSnapshot(io, chatChannel(roomId), roomId, participants, presence);
}

app.get("/rooms/:roomId/users", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
}, requireSession(provider), asyncHandler(async (req, res) => {
  const { roomId } = req.params;
  const { user } = res.locals.session;
  const access = await roomAccess(databaseRequest, roomId, user.id);
  if (!access) return res.sendStatus(404);
  res.json({ members: membersForRoom(roomId, user, access) });
}));

app.post("/rooms/:roomId/commands", requireSession(provider), asyncHandler(async (req, res) => {
  const stream = io.sockets.sockets.get(req.body?.streamId);
  if (!stream || stream.data.token !== bearerToken(req) || stream.data.session.user.id !== res.locals.session.user.id) {
    return res.status(409).json({ error: "Reconnect to the room and try again." });
  }
  const result = await stream.data.commands.run(req.params.roomId, req.body);
  if (result) res.json(result);
  else res.sendStatus(204);
}));

app.use((error, _req, res, _next) => {
  if (error instanceof RoomCommandError) return res.status(error.status).json({ error: error.message });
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

async function writePresence(body) {
  const response = await databaseRequest("/guest-sessions/presence", { method: "POST", body });
  if (!response.ok) throw new Error("Could not persist presence");
}

const presence = createPresence((id, online) => writePresence({ id, online }), async (user, online) => {
  const response = await databaseRequest("/conversations?" + new URLSearchParams({ userId: user.id }));
  if (!response.ok) throw new Error("Could not load presence recipients");
  for (const { roomId } of await response.json()) {
    io.to(chatChannel(roomId)).emit("presence", { id: rosterId(roomId, user.id), online });
  }
});

const bindRoomCommands = roomCommands(io, databaseRequest);
io.on("connection", (socket) => {
  const { user } = socket.data.session;
  socket.join(guestChannel(user.id));
  socket.once("disconnect", presence.connect(user));
  const commands = bindRoomCommands(socket);
  socket.data.commands = commands;

  function broadcastPresence(event) {
    io.emit(event, { error: null, message: { users: io.sockets.sockets.size } });
  }

  broadcastPresence("userConnected");

  function announceDeparture(channel) {
    const others = io.sockets.adapter.rooms.get(channel) ?? [];
    for (const socketId of others) {
      if (socketId !== socket.id && io.sockets.sockets.get(socketId)?.data.session.user.id === user.id) return;
    }
    socket.to(channel).emit("room:left", { id: rosterId(channel.slice("chat:".length), user.id) });
  }
  socket.on("disconnecting", () => {
    for (const channel of socket.rooms) if (channel.startsWith("chat:")) announceDeparture(channel);
  });

  socket.on("join:room", async (data, ack) => {
    const roomId = requestedRoom(data);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!roomId) return reply({ error: "Invalid chat room" });
    try {
      const access = await roomAccess(databaseRequest, roomId, user.id);
      if (!access) return reply({ error: "Chat room unavailable" });
      if (!socket.connected) return;
      const channel = chatChannel(roomId);
      await socket.join(channel);
      const members = membersForRoom(roomId, user, access);
      reply({ error: null, members });
      socket.to(channel).emit("room:joined", {
        id: rosterId(roomId, user.id), displayName: user.displayName, online: true, present: true
      });
    } catch {
      reply({ error: "Could not join the chat" });
    }
  });

  socket.on("leave:room", (data) => {
    const roomId = requestedRoom(data);
    if (!roomId) return;
    commands.stopTyping(roomId);
    if (socket.rooms.has(chatChannel(roomId))) announceDeparture(chatChannel(roomId));
    socket.leave(chatChannel(roomId));
  });

  for (const type of ["typing:start", "typing:stop", "read", "message"]) {
    socket.on(type, async (data, ack) => {
      try {
        const result = await commands.run(requestedRoom(data), { ...data, type });
        if (typeof ack === "function") ack(result ?? { error: null });
      } catch (error) {
        const message = error instanceof RoomCommandError ? error.message : "Could not save the update";
        if (typeof ack === "function") ack({ error: message });
        if (!(error instanceof RoomCommandError)) console.error("[api] Room command failed", error.message);
      }
    });
  }

  socket.on("disconnect", () => broadcastPresence("userDisconnected"));
  socket.on("error", (error) => console.error("[api] Socket error", error.message));
});

// Reconcile the previous process's sockets before accepting connections.
if (process.env.AUTH_PROVIDER === "guest") {
  await retryPresence(() => writePresence({ reset: true }));
}
server.listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
