import type { Handle } from '@sveltejs/kit/hooks';
import { getSession } from '#lib/server/backend.server.ts';
import { themeSettings } from '#lib/server/theme.server.ts';

export const handle: Handle = async ({ event, resolve }) => {
  // Layout and room loads run concurrently and share one credential check per request.
  let session: ReturnType<App.Locals['getSession']> | undefined;
  event.locals.getSession = () => session ??= getSession(event).then(
    session => ({ session, sessionError: false }),
    () => ({ session: null, sessionError: true })
  );
  const { theme } = themeSettings(event.cookies);
  // Only replace the marker in the opening tag, never text supplied by a guest.
  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('<html lang="en" data-theme="__CHAT_THEME__">', `<html lang="en" data-theme="${theme}">`)
  });
  if (event.route.id && !event.url.pathname.startsWith('/api/')) {
    response.headers.set('cache-control', 'private, no-store');
  }
  return response;
};
