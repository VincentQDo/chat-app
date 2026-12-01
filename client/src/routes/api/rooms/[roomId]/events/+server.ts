import type { RequestHandler } from './$types';
import { roomPath } from '#lib/server/backend.server.ts';
import { roomStream } from '#lib/server/room-stream.server.ts';

export const GET: RequestHandler = (event) => roomStream(event, roomPath(event.params.roomId));
