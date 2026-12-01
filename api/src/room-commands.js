import { withAuthorPresence } from "./roster.js";
import { deliverReads } from "./receipt-delivery.js";
import { randomUUID } from "node:crypto";

export const chatChannel = (roomId) => `chat:${roomId}`;

export class RoomCommandError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Both the legacy Socket.IO client and the HTTP stream client execute commands
// against a joined, authenticated socket. Typing state belongs to that socket.
export function roomCommands(io, databaseRequest) {
  const typingSockets = new Map();

  return (socket) => {
    const { user } = socket.data.session;
    const typingRooms = new Set();
    const typingKey = (roomId) => JSON.stringify([roomId, user.id]);
    const typing = (roomId) => ({ userId: user.id, displayName: user.displayName, roomId });

    function stopTyping(roomId) {
      if (!typingRooms.delete(roomId)) return;
      const key = typingKey(roomId);
      const active = typingSockets.get(key);
      active.delete(socket.id);
      if (!active.size) {
        typingSockets.delete(key);
        socket.to(chatChannel(roomId)).emit("typing:stop", typing(roomId));
      }
    }

    async function run(roomId, data) {
      if (!socket.connected || !socket.rooms.has(chatChannel(roomId))) {
        throw new RoomCommandError(409, "Join the chat again before sending.");
      }
      switch (data?.type) {
        case "typing:start": {
          const key = typingKey(roomId);
          const active = typingSockets.get(key) ?? new Set();
          if (!active.size) socket.to(chatChannel(roomId)).emit("typing:start", typing(roomId));
          active.add(socket.id);
          typingSockets.set(key, active);
          typingRooms.add(roomId);
          return;
        }
        case "typing:stop":
          stopTyping(roomId);
          return;
        case "receipt-preference": {
          if (data.enabled !== undefined && typeof data.enabled !== "boolean") throw new RoomCommandError(400, "Expected a boolean preference.");
          const response = await databaseRequest("/guest-sessions/receipt-preference", {
            method: "POST", body: { userId: user.id, enabled: data.enabled }
          });
          if (!response.ok) throw new RoomCommandError(503, "Preference unavailable");
          const preference = await response.json();
          if (data.enabled !== undefined) io.to(`guest:${user.id}`).emit("receipt-preference", preference);
          return preference;
        }
        case "read": {
          if (!Array.isArray(data.statuses)) throw new RoomCommandError(400, "Expected message receipts.");
          const ids = new Set(data.statuses.slice(0, 100).map(status => status?.messageId));
          const statuses = [...ids].filter(id => typeof id === "string" && id.length > 0 && id.length <= 128)
            .map(messageId => ({ messageId, userId: user.id, status: "read" }));
          if (!statuses.length) return;
          const response = await databaseRequest("/messages/status", { method: "PATCH", body: { statuses, roomId } });
          if (!response.ok) throw new Error("Could not save receipts");
          const saved = deliverReads(io, roomId, user, await response.json());
          return { statuses: saved };
        }
        case "message": {
          const content = data.content;
          if (typeof content !== "string" || !content.trim() || content.length > 2000) {
            throw new RoomCommandError(400, "Messages must contain between 1 and 2,000 characters");
          }
          stopTyping(roomId);
          const response = await databaseRequest("/messages", {
            method: "POST",
            body: {
              messageId: randomUUID(), userId: user.id, authorDisplayName: user.displayName,
              roomId, content, contentType: "text", createdAt: Date.now(), status: "delivered",
            },
          });
          if (!response.ok) throw new Error("Could not save the message");
          const message = withAuthorPresence(await response.json());
          const result = { roomId, error: null, message };
          socket.to(chatChannel(roomId)).emit("message", { ...result, message: { ...message, statuses: [] } });
          socket.emit("delivered", {
            roomId,
            success: { statuses: message.statuses.map(status => ({ ...status, messageId: message.messageId })) },
          });
          return result;
        }
        default:
          throw new RoomCommandError(400, "Unknown room command.");
      }
    }

    socket.on("disconnect", () => {
      for (const roomId of typingRooms) stopTyping(roomId);
    });
    return { run, stopTyping };
  };
}
