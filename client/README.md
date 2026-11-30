# Banter Box client

The Next.js client lives in `src/app`. The chat entry point is `src/app/chat/global/page.tsx`. The auth context is in `src/lib/auth-provider.tsx`, and the HTTP session calls are in `src/services/auth-service.ts`.

Use the [root development instructions](../README.md#local-development) to start the client in mock mode or with the local API and SQLite service. From this directory, `npm run lint` and `npm run typecheck` check client changes.
