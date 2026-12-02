import { getAllMessages } from "./storage/messages.js";
import { withAuthorPresence } from "./roster.js";

export async function roomHistory(roomId, userId, { limit, cursor }) {
  const rows = await getAllMessages(limit, 0, roomId, cursor, userId);
  if (!cursor?.startsWith("after:")) rows.reverse();
  return rows.map(withAuthorPresence);
}
