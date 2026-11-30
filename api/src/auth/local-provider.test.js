import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalAuthProvider } from "./local-provider.js";
import { createAuthProvider } from "./provider.js";

const credentials = { email: "alex@example.test", password: "local-chat" };

test("stub resolves a valid session and rejects missing, revoked, or expired sessions", async () => {
  let now = 1_000;
  const provider = createLocalAuthProvider({ now: () => now });
  assert.equal(await provider.signIn({ ...credentials, password: "wrong" }), null);
  assert.equal(await provider.resolveSession("unknown"), null);

  const first = await provider.signIn(credentials);
  const second = await provider.signIn(credentials);
  assert.equal(first.user.id, second.user.id);
  assert.notEqual(first.token, second.token);
  assert.deepEqual(await provider.resolveSession(first.token), { user: first.user, expiresAt: first.expiresAt });

  await provider.signOut(first.token);
  assert.equal(await provider.resolveSession(first.token), null);
  assert.ok(await provider.resolveSession(second.token));
  now = second.expiresAt;
  assert.equal(await provider.resolveSession(second.token), null);
});

test("the API requires an explicit provider and rejects stub use outside local development", () => {
  const config = { name: "stub", environment: "development", host: "127.0.0.1" };
  assert.doesNotThrow(() => createAuthProvider(config));
  assert.throws(() => createAuthProvider({ ...config, name: undefined }), /AUTH_PROVIDER/);
  assert.throws(() => createAuthProvider({ ...config, environment: "production" }), /non-production/);
  assert.throws(() => createAuthProvider({ ...config, host: "0.0.0.0" }), /loopback/);
});
