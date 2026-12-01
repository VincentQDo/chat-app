import type { RequestHandler } from './$types';
import { backend, mockMode, privateJson, readMutation, relay, saveSession } from '#lib/server/backend.server';

export const POST: RequestHandler = async (event) => {
  const { token } = await readMutation(event);
  if (mockMode() || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return privateJson({ error: 'Guest session unavailable.' }, 401);
  }
  const response = await backend(event, '/auth/session', {}, token);
  if (!response.ok) return relay(response);
  const { user, expiresAt } = await response.json();
  saveSession(event, token, expiresAt);
  return privateJson({ user, expiresAt });
};
