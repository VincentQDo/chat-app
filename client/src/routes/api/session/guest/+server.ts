import type { RequestHandler } from './$types';
import { backend, getSession, mockMode, postJson, privateJson, readMutation, relay, saveSession, setMockSession } from '#lib/server/backend.server';

export const POST: RequestHandler = async (event) => {
  const { username } = await readMutation(event);
  if (typeof username !== 'string' || !username.trim() || username.length > 40) {
    return privateJson({ error: 'Choose a username between 1 and 40 characters.' }, 400);
  }
  if (mockMode()) {
    setMockSession(event, true);
    return privateJson(await getSession(event), 201);
  }
  const response = await backend(event, '/auth/guest', postJson({ username }));
  if (!response.ok) return relay(response);
  const { user, expiresAt, token } = await response.json();
  saveSession(event, token, expiresAt);
  return privateJson({ user, expiresAt }, 201);
};
