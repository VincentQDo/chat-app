# Banter Box

Banter Box has a SvelteKit frontend, an Express and Socket.IO chat API, and a separate SQLite service. The browser talks only to the UI origin. SvelteKit renders chat history and forwards live messages, typing and read receipts over a room event stream.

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

Choose a username to join. Use two browser profiles to try messaging as different guests. To start a private conversation, choose **Share guest ID** from one guest’s user menu, then paste the ID into **New Chat** in the other profile. Either guest can reopen the conversation from the sidebar or by entering the same ID again.

The launcher starts SQLite on port 8000, the API on 8080, and the client on 3000. It labels the logs, waits for services to be ready, and shuts them down on Ctrl+C. Both dev modes reload when you edit their source. The guest menu includes a Night/Light theme selector. Set `THEME_SWITCHER_ENABLED=false` to use Night for everyone. Copy [.env.example](.env.example) to a root `.env` to change the ports, shared local API key, or database directory.

Live development stores data in `database/data/data.db` by default. For a disposable database with a sample message, use `npm run dev:live -- --temp-db`. The launcher deletes that database on shutdown. The database applies pending migrations before it accepts requests. For an explicit migration command or to inspect migration status, use `npm --prefix database run migrate` or `npm --prefix database run migrate:status` with the same `DB_DIR` as the service.

## Guest identity

Guests join with a username of 1–40 characters. The backend generates a guest ID and a 90-day credential. Names can repeat. The UI server holds the credential in a host-only HttpOnly cookie and passes it to the chat API on the guest's behalf. SQLite stores a hash of the credential. Signing out revokes it. Clearing the session cookie or changing the UI origin requires joining again.

Returning guests on the same UI origin can keep their existing ID, direct messages and history. The sign-in page exchanges a valid legacy local-storage credential for the session cookie, then verifies the cookie-backed identity before clearing the old credential. A temporary backend failure offers a retry.

Set `AUTH_PROVIDER=guest` for the API, with `DB_URL`, the database's matching `API_KEY`, and the UI origins in `CLIENT_ORIGIN`. The Helm chart selects guest mode by default.

## Deployment

The [deployment runbook](deploy/README.md) covers running all three services on one Kubernetes machine or leaving the UI on Vercel with the API and SQLite installed together. GitHub Actions checks and publishes the images. Follow the [one-time automatic deployment setup](deploy/continuous-delivery.md) to have K3s pull successful main releases.

## Checks

```sh
npm run check
npm test
npx playwright install chromium --only-shell
npm run test:browser
```

The browser tests run against a live stack and disposable SQLite database. They cover global and direct messages, guest session recovery, and access to private conversations.
