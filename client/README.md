# Banter Box client

SvelteKit renders the sign-in page, chat sidebar and first page of messages on the server. Svelte 5 runes manage the open room and its composer. In live mode the browser uses same-origin HTTP for guest sessions and commands, and one EventSource for the active room. The chat API continues to support Socket.IO clients.

- Put upstream calls and credentials in `src/lib/server/*.server.ts`. The handlers in `src/routes/api` expose the specific operations the browser needs. Keep layout and page data limited to fields that guests can see.
- The active room controller in `src/lib/chat/room.svelte.ts` owns its stream, timers and requests. It reconciles missed messages after a reconnect and retains up to 200 messages in memory.
- Configure daisyUI themes in `src/app.css`. Night is the default. The guest menu offers Night and Light when `THEME_SWITCHER_ENABLED=true`. The server validates the theme cookie and renders the selected theme in the opening HTML tag. Setting the flag to `false` pins Night across reloads.
- Set `CHAT_API_URL` to the API URL reachable from the server. The production build uses adapter-node by default and adapter-vercel in a Vercel build. Set `ORIGIN` to the public UI origin when running adapter-node behind a proxy.

Run `npm run check`, `npm test`, and `npm run test:browser` from the repository root. Run `npm run build` from this directory to produce the Node server. See the [local setup guide](../README.md#local-development) and [deployment runbook](../deploy/README.md).
