import type { RequestHandler } from './$types';
import { backend, postJson, readMutation, relay, requireToken, roomPath } from '#lib/server/backend.server.ts';

export const POST: RequestHandler = async (event) => {
  requireToken(event);
  const roomId = roomPath(event.params.roomId);
  const command = await readMutation(event);
  return relay(await backend(event, `/rooms/${roomId}/commands`, postJson(command)));
};
