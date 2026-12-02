const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const isRoomId = id => uuidPattern.test(id);

export async function roomAccess(getConversation, roomId, userId) {
  if (roomId === "global") return { peer: null };
  if (!isRoomId(roomId)) return null;
  return getConversation(userId, roomId);
}
