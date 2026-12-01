import type { RequestHandler } from './$types';
import { backend, postJson, readMutation, relay, requireToken } from '#lib/server/backend.server.ts';

export const GET: RequestHandler = async (event) => {
  requireToken(event);
  return relay(await backend(event, '/conversations'));
};

export const POST: RequestHandler = async (event) => {
  requireToken(event);
  const { recipientId } = await readMutation(event);
  return relay(await backend(event, '/conversations', postJson({ recipientId })));
};
