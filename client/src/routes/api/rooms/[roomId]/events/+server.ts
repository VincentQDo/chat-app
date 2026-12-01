import type { RequestHandler } from './$types';
import { roomPath } from '#lib/server/backend.server';
import { roomStream } from '#lib/server/room-stream.server';

export const GET: RequestHandler = (event) => roomStream(event, roomPath(event.params.roomId));
