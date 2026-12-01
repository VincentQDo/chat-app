import type { RequestHandler } from './$types';
import { backend, relay, requireToken, roomPath } from '#lib/server/backend.server.ts';

export const GET: RequestHandler = async (event) => {
  requireToken(event);
  const id = roomPath(event.params.roomId);
  const path = id === 'global' ? '/globalmessages' : `/conversations/${id}/messages`;
  return relay(await backend(event, path));
};
