import type { RequestHandler } from './$types';
import { backend, clearSession, mockMode, readMutation, relay, sessionToken, setMockSession } from '#lib/server/backend.server.ts';

export const POST: RequestHandler = async (event) => {
  await readMutation(event);
  if (mockMode()) {
    setMockSession(event, false);
  } else if (sessionToken(event)) {
    const response = await backend(event, '/auth/sign-out', { method: 'POST' });
    if (!response.ok) return relay(response);
    clearSession(event);
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
};
