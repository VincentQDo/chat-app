import { loadRoom } from '#lib/server/room.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = event => loadRoom(event, event.params.roomId);
