import { randomUUID } from "node:crypto";

export function socketSessions(io, provider) {
  const socketsByToken = new Map();

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const session = typeof token === "string" && await provider.resolveSession(token);
      if (!session || session.expiresAt <= Date.now()) {
        const error = new Error("Authentication required");
        error.data = { code: "UNAUTHENTICATED" };
        return next(error);
      }
      socket.data.session = session;
      socket.data.token = token;
      next();
    } catch {
      next(new Error("Failed to check session"));
    }
  });

  io.on("connection", (socket) => {
    const { session, token } = socket.data;
    const sessionRoom = socketsByToken.get(token) ?? randomUUID();
    socketsByToken.set(token, sessionRoom);
    socket.join(sessionRoom);

    socket.use(async (_event, next) => {
      try {
        if (await provider.resolveSession(token)) return next();
        expire(socket);
      } catch {
        next(new Error("Failed to check session"));
      }
    });

    // Recheck long sessions before reaching Node's maximum timeout delay.
    let expiryTimer;
    function scheduleExpiry() {
      const remaining = session.expiresAt - Date.now();
      if (remaining <= 0) return expire(socket);
      expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, 2 ** 31 - 1));
      expiryTimer.unref();
    }
    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      if (!io.sockets.adapter.rooms.has(sessionRoom)) socketsByToken.delete(token);
    });
    scheduleExpiry();
  });

  function expire(socket) {
    socket.emit("session:ended");
    socket.disconnect(true);
  }

  return (token) => {
    const sessionRoom = socketsByToken.get(token);
    if (!sessionRoom) return;
    io.to(sessionRoom).emit("session:ended");
    io.in(sessionRoom).disconnectSockets(true);
  };
}
