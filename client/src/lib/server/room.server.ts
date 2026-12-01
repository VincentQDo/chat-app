import { error, type RequestEvent } from '@sveltejs/kit';
import type { Message, TypingUser } from '#lib/types.ts';
import { backend, mockMode, roomPath } from './backend.server';
import { mockMessages, mockTypingUsers } from './mock.server';

export async function loadRoom(event: RequestEvent, id: string) {
  const roomId = roomPath(id);
  const messages: Message[] = [];
  const mockTyping: TypingUser[] = [];
  const room = { roomId, messages, mockTyping, historyError: false };
  if (!(await event.locals.getSession()).session) return room;
  if (mockMode()) {
    if (id !== 'global') error(404, 'Conversation unavailable.');
    return { ...room, messages: mockMessages, mockTyping: mockTypingUsers };
  }
  const path = roomId === 'global' ? '/globalmessages' : `/conversations/${roomId}/messages`;
  const response = await backend(event, path).catch(() => null);
  if (response?.ok) return { ...room, messages: await response.json() as Message[] };
  await response?.body?.cancel();
  if (response?.status === 404 || response?.status === 403) error(404, 'Conversation unavailable.');
  return { ...room, historyError: true };
}
