import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
  CHAT_API_URL: { schema: value => value ?? '' },
  CHAT_MODE: { schema: value => value ?? 'live' },
  THEME_SWITCHER_ENABLED: { schema: value => value ?? 'true' }
});
