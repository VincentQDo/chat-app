import { redirect } from '@sveltejs/kit';
import type { Conversation } from '#lib/types.ts';
import { backend } from '#lib/server/backend.server.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async event => {
  event.depends('app:conversations');
  const { mock, session, sessionError } = await event.parent();
  if (!session && !sessionError) {
    const next = event.url.pathname;
    redirect(303, next.startsWith('/chat/dm/') ? `/signin?next=${encodeURIComponent(next)}` : '/signin');
  }
  let conversations: Conversation[] = [];
  if (mock || !session) return { conversations, conversationsError: false };
  try {
    const response = await backend(event, '/conversations');
    if (response.ok) {
      conversations = await response.json();
      return { conversations, conversationsError: false };
    }
    await response.body?.cancel();
  } catch {
    // Keep the active room usable while the conversation list is unavailable.
  }
  return { conversations, conversationsError: true };
};
