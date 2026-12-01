import type { RequestHandler } from './$types';
import { backend, relay, requireToken, roomPath } from '#lib/server/backend.server.ts';

export const GET: RequestHandler = async (event) => {
  requireToken(event);
  const id = roomPath(event.params.roomId);
  const path = id === 'global' ? '/globalmessages' : `/conversations/${id}/messages`;
  const query = new URLSearchParams();
  for (const name of ['cursor', 'limit']) {
    const value = event.url.searchParams.get(name);
    if (value !== null) query.set(name, value);
  }
  return relay(await backend(event, path + (query.size ? '?' + query : '')));
};
