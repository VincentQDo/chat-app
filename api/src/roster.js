import { createHmac, randomBytes } from "node:crypto";

const rosterKey = randomBytes(32);

export function rosterId(roomId, guestId) {
  return createHmac("sha256", rosterKey).update(JSON.stringify([roomId, guestId])).digest("base64url");
}

export function withAuthorPresence(message) {
  return { ...message, authorPresenceId: rosterId(message.roomId, message.userId) };
}

// Socket membership supplies current occupants; a private room also includes its offline peer.
export function rosterSnapshot(io, channel, roomId, participants, presence) {
  const occupants = new Map();
  for (const socketId of io.sockets.adapter.rooms.get(channel) ?? []) {
    const guest = io.sockets.sockets.get(socketId)?.data.session.user;
    if (guest) occupants.set(guest.id, guest);
  }
  return Array.from(participants ?? occupants.values(), guest => ({
    id: rosterId(roomId, guest.id),
    displayName: guest.displayName,
    online: presence.online(guest.id),
    present: occupants.has(guest.id)
  }));
}
