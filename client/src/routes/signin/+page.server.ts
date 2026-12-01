import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, url }) => {
  const { session } = await parent();
  if (session) {
    const next = url.searchParams.get('next');
    redirect(303, next && /^\/chat\/dm\/[\w-]+$/.test(next) ? next : '/chat/global');
  }
};
