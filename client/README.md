# Banter Box client

SvelteKit renders the sign-in page, chat sidebar and first page of messages on the server. Svelte 5 runes manage the open room and its composer. In live mode the browser uses same-origin HTTP for guest sessions and commands, and one EventSource for the active room. The chat API continues to support Socket.IO clients.

- Put upstream calls and credentials in `src/lib/server/*.server.ts`. The handlers in `src/routes/api` expose the specific operations the browser needs. Keep layout and page data limited to fields that guests can see.
- The active room controller in `src/lib/chat/room.svelte.ts` owns its stream, timers and requests. It reconciles missed messages after a reconnect and retains up to 200 messages in memory.
- Configure daisyUI themes in `src/app.css`. Night is the default. The guest menu offers Night and Light when `THEME_SWITCHER_ENABLED=true`. The server validates the theme cookie and renders the selected theme in the opening HTML tag. Setting the flag to `false` pins Night across reloads.
- Set `CHAT_API_URL` to the API URL reachable from the server. The production build uses adapter-node by default and adapter-vercel in a Vercel build. Set `ORIGIN` to the public UI origin when running adapter-node behind a proxy.

Run `npm run check`, `npm test`, and `npm run test:browser` from the repository root. Run `npm run build` from this directory to produce the Node server. See the [local setup guide](../README.md#local-development) and [deployment runbook](../deploy/README.md).

Room history loads 100 messages at a time. Load earlier or newer pages to move through the conversation while keeping at most 200 saved messages in the transcript. Read receipts require a visible message in an active tab and an enabled guest preference. Turning them off preserves previously shared receipts.

The room count tracks distinct guests with the room open. A private conversation also lists its other participant when offline. Presence uses the chart’s single chat API replica and a three-second disconnect grace period. Restarting that API reconciles persisted online flags before it accepts sessions.

The chat API exposes `GET /rooms/:roomId/users` for authenticated callers. Supply a guest bearer token on the server. A successful read returns `{ members: [{ id, displayName, online, present }] }` with private, no-store caching. Each ID is scoped to the room. `online` reflects guest connection state including the disconnect grace period. `present` means at least one tab currently has that room open. Reading the snapshot never joins the room. Missing credentials or an invalid session return 401. Unknown rooms and private rooms outside the caller’s membership both return 404. The SvelteKit UI receives this same snapshot when its room stream connects.
