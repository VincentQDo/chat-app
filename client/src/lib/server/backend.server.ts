import { dev } from '$app/env';
import { CHAT_API_URL, CHAT_MODE } from '$app/env/private';
import { error, json, type RequestEvent } from '@sveltejs/kit';
import type { Session } from '#lib/types';
import { mockCurrentUser } from './mock.server';

const sessionCookie = 'chat_session';
const mockCookie = 'chat_mock';

export function mockMode() {
  return CHAT_MODE === 'mock';
}

export function apiUrl() {
  const url = CHAT_API_URL || (dev ? 'http://127.0.0.1:8080' : undefined);
  if (!url) error(503, 'Chat service is unavailable.');
  return url;
}

export function sessionToken(event: RequestEvent) {
  return event.cookies.get(sessionCookie);
}

export function requireToken(event: RequestEvent) {
  const token = sessionToken(event);
  if (!token) error(401, 'Join the chat first.');
  return token;
}

export function saveSession(event: RequestEvent, token: string, expiresAt: number) {
  event.cookies.set(sessionCookie, token, {
    path: '/', httpOnly: true, secure: event.url.protocol === 'https:', sameSite: 'lax', expires: new Date(expiresAt)
  });
}

export function clearSession(event: RequestEvent) {
  event.cookies.delete(sessionCookie, { path: '/' });
}

export function setMockSession(event: RequestEvent, signedIn: boolean) {
  event.cookies.set(mockCookie, signedIn ? 'on' : 'off', {
    path: '/', httpOnly: true, secure: event.url.protocol === 'https:', sameSite: 'lax'
  });
}

export function privateJson(value: unknown, status = 200) {
  return json(value, { status, headers: { 'cache-control': 'private, no-store' } });
}

// Forward only server-selected headers and paths. Keep browser cookies on the UI origin.
export async function backend(event: RequestEvent, path: string, init: RequestInit = {}, token = sessionToken(event)) {
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  try {
    return await fetch(new URL(path, apiUrl()), {
      ...init, headers, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([event.request.signal, AbortSignal.timeout(10000)])
    });
  } catch {
    error(503, 'The chat service is temporarily unavailable.');
  }
}

export async function getSession(event: RequestEvent): Promise<Session | null> {
  if (mockMode()) {
    return event.cookies.get(mockCookie) === 'off' ? null : { user: mockCurrentUser, expiresAt: 8640000000000000 };
  }
  if (!sessionToken(event)) return null;
  const response = await backend(event, '/auth/session');
  if (response.status === 401) {
    await response.body?.cancel();
    clearSession(event);
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel();
    error(503, 'Could not check your session. Try again.');
  }
  const { user, expiresAt } = await response.json();
  return { user, expiresAt };
}

export async function readMutation(event: RequestEvent): Promise<Record<string, unknown>> {
  const origin = event.request.headers.get('origin');
  if (origin && origin !== event.url.origin) error(403, 'Cross-origin request refused.');
  if (event.request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    error(415, 'Expected a JSON request.');
  }
  let body: unknown;
  try { body = await event.request.json(); } catch { error(400, 'Invalid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) error(400, 'Expected a JSON object.');
  return body as Record<string, unknown>;
}

export const postJson = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
});

export function relay(response: Response) {
  return new Response(response.body, {
    status: response.status,
    headers: {
      'cache-control': 'private, no-store',
      'content-type': response.headers.get('content-type') ?? 'application/json',
      'x-content-type-options': 'nosniff'
    }
  });
}

export function roomPath(roomId: string) {
  if (roomId !== 'global' && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(roomId)) {
    error(404, 'Chat room unavailable.');
  }
  return roomId;
}
