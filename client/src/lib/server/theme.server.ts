import { THEME_SWITCHER_ENABLED } from '$app/env/private';
import type { Cookies } from '@sveltejs/kit';

export const themeCookie = 'chat_theme';

export function themeSettings(cookies: Cookies) {
  const themeSwitcherEnabled = THEME_SWITCHER_ENABLED === 'true';
  const theme = themeSwitcherEnabled && cookies.get(themeCookie) === 'light' ? 'light' : 'night';
  return { theme, themeSwitcherEnabled } as const;
}
