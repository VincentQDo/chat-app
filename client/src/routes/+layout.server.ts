import { mockMode } from '#lib/server/backend.server.ts';
import { themeSettings } from '#lib/server/theme.server.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async event => ({
  ...themeSettings(event.cookies),
  mock: mockMode(),
  ...await event.locals.getSession()
});
