# Banter Box

Banter Box has a Next.js client, an Express and Socket.IO chat API, and a separate SQLite service. The browser uses HTTP for sign-in and message history, and Socket.IO for live messages, typing, and read receipts.

## Local development

Use the Node version in [.nvmrc](.nvmrc). From the repository root:

```sh
nvm install
nvm use
npm run setup
npm run dev
```

Open [Global Chat](http://127.0.0.1:3000/chat/global). This starts only the client in mock mode with sample conversations and a sample user. Messages added in this mode reset on reload.

For local sign-in and real messaging:

```sh
npm run dev:live
```

Open the same URL and sign in with either test account. Use two separate browser tabs or profiles to exercise messages and receipts.

| Email | Password |
| --- | --- |
| alex@example.test | local-chat |
| maya@example.test | local-chat |

The launcher starts SQLite on port 8000, the API on 8080, and the client on 3000. It labels the logs, waits for services to be ready, and shuts them down on Ctrl+C. Both dev modes reload when you edit their source. Copy [.env.example](.env.example) to a root `.env` to change the ports, shared local API key, or database directory.

Live development stores data in `database/data/data.db` by default. For a disposable database with a sample message, use `npm run dev:live -- --temp-db`. The launcher deletes that database on shutdown. The database applies pending migrations before it accepts requests. For an explicit migration command or to inspect migration status, use `npm --prefix database run migrate` or `npm --prefix database run migrate:status` with the same `DB_DIR` as the service.

## Auth

The app uses a provider-independent user shape and a single session contract. The browser signs in at `POST /auth/sign-in`, restores its session using `GET /auth/session`, and revokes it with `POST /auth/sign-out`. The API validates the same session for HTTP and Socket.IO. Chat writes use the authenticated user ID and store a display name for rendering. Older message records keep their original author labels.

The local provider’s sessions expire after eight hours and clear when the API restarts. Signup and password reset display an unavailable state until a provider supports them. To add a provider, implement the interface in [provider.js](api/src/auth/provider.js) and register it in `createAuthProvider`. Map provider identities to stable app user IDs in that adapter.

The stub is loopback-only and refused in production. Externally hosted production client builds require `NEXT_PUBLIC_CLIENT_MODE=live` and `NEXT_PUBLIC_API_URL`. A production API deployment requires a real provider, the database service URL (`DB_URL`), matching `API_KEY` values on both services, and the browser’s origin in `CLIENT_ORIGIN`.

## Deployment

The [deployment runbook](deploy/README.md) covers running all three services on one Kubernetes machine or leaving the UI on Vercel with the API and SQLite installed together. GitHub Actions checks and publishes the images. Helm installs them from the machine's Kubernetes context.

## Checks

```sh
npm run check
npm test
npx playwright install chromium --only-shell
npm run test:browser
```

The browser test starts its own live stack and disposable SQLite database. It signs in as two users, verifies delivery and read receipts, reloads history, and checks that sign-out revokes HTTP and Socket.IO access.
