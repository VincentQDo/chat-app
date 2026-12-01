import { error } from '@sveltejs/kit';
import { privateJson, readMutation } from '#lib/server/backend.server.ts';
import { themeCookie, themeSettings } from '#lib/server/theme.server.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async event => {
  const { theme } = await readMutation(event);
  if (!themeSettings(event.cookies).themeSwitcherEnabled) error(403, 'Theme selection is disabled.');
  if (theme !== 'night' && theme !== 'light') error(400, 'Choose a supported theme.');
  event.cookies.set(themeCookie, theme, {
    path: '/', sameSite: 'lax', httpOnly: true, secure: event.url.protocol === 'https:', maxAge: 31536000
  });
  return privateJson({ theme });
};
