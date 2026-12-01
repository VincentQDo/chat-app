import type { RequestHandler } from './$types';
import { getSession, privateJson } from '#lib/server/backend.server.ts';

export const GET: RequestHandler = async (event) => {
  const session = await getSession(event);
  return session ? privateJson(session) : privateJson({ error: 'Join the chat first.' }, 401);
};
