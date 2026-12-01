import { io } from 'socket.io-client';
import type { RequestEvent } from '@sveltejs/kit';
import { apiUrl, privateJson, requireToken } from './backend.server';

export async function roomStream(event: RequestEvent, roomId: string): Promise<Response> {
  const socket = io(apiUrl(), {
    auth: { token: requireToken(event) }, transports: ['websocket'],
    autoConnect: false, reconnection: false, forceNew: true, timeout: 8000
  });
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  let joined = false;
  let finishHandshake!: (status: number) => void;
  const handshake = new Promise<number>(resolve => { finishHandshake = resolve; });

  function dispose() {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    event.request.signal.removeEventListener('abort', close);
    socket.removeAllListeners();
    socket.disconnect();
    finishHandshake(503);
  }

  function close() {
    if (closed) return;
    dispose();
    controller.close();
  }

  function write(frame: string) {
    if (closed) return;
    // A suspended reader can recover its history on reconnect.
    if ((controller.desiredSize ?? 0) < -64) return close();
    controller.enqueue(encoder.encode(frame));
  }
  function emit(name: string, data: unknown) {
    write(`event: ${name}\ndata: ${JSON.stringify(data ?? {})}\n\n`);
  }

  const body = new ReadableStream<Uint8Array>({
    start(stream) { controller = stream; },
    cancel: dispose
  });

  for (const name of ['message', 'read', 'delivered', 'typing:start', 'typing:stop', 'receipt-preference', 'room:joined', 'room:left', 'presence', 'conversations:changed']) {
    socket.on(name, (data: unknown) => { if (joined) emit(name, data); });
  }
  socket.on('session:ended', () => {
    if (joined) emit('session:ended', {});
    finishHandshake(401);
    close();
  });
  socket.on('connect_error', (err: Error & { data?: { code?: string } }) => {
    finishHandshake(err.data?.code === 'UNAUTHENTICATED' ? 401 : 503);
    close();
  });
  socket.on('disconnect', close);
  socket.on('connect', () => {
    socket.timeout(8000).emit('join:room', { roomId }, (err: Error | null, result?: { error: string | null; members?: unknown[] }) => {
      if (closed) return;
      if (err || !result || result.error) {
        finishHandshake(result?.error === 'Chat room unavailable' ? 404 : 503);
        close();
        return;
      }
      joined = true;
      emit('ready', { streamId: socket.id, members: result.members ?? [] });
      heartbeat = setInterval(() => write(': keepalive\n\n'), 15000);
      finishHandshake(200);
    });
  });
  event.request.signal.addEventListener('abort', close, { once: true });
  if (event.request.signal.aborted) close();
  else socket.connect();

  const status = await handshake;
  if (status !== 200) {
    return privateJson({ error: status === 401 ? 'Guest session ended.' : 'Chat room unavailable.' }, status);
  }
  return new Response(body, { headers: {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'private, no-store, no-transform',
    'x-accel-buffering': 'no'
  } });
}
