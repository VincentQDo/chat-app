import { createLocalAuthProvider } from "./local-provider.js";

/**
 * @typedef {{id: string, displayName: string, email: string}} AuthUser
 * @typedef {{user: AuthUser, expiresAt: number}} Session
 * @typedef {{
 *   signIn(credentials: {email: string, password: string}): Promise<(Session & {token: string}) | null>,
 *   resolveSession(token: string): Promise<Session | null>,
 *   signOut(token: string): Promise<void>,
 * }} AuthProvider
 */

/** @returns {AuthProvider} */
export function createAuthProvider({ name, environment, host }) {
  if (name !== "stub") {
    throw new Error("Configure AUTH_PROVIDER. The local stub is the only provider currently installed.");
  }
  if (environment === "production" || !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("AUTH_PROVIDER=stub requires a non-production API bound to a loopback address.");
  }
  return createLocalAuthProvider();
}
