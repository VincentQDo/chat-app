import { createLocalAuthProvider } from "./local-provider.js";
import { createGuestProvider } from "./guest-provider.js";

/**
 * @typedef {{id: string, displayName: string, email?: string}} AuthUser
 * @typedef {{user: AuthUser, expiresAt: number}} Session
 * @typedef {{
 *   signIn?: (credentials: {email: string, password: string}) => Promise<(Session & {token: string}) | null>,
 *   joinGuest?: (username: string) => Promise<Session & {token: string}>,
 *   resolveSession(token: string): Promise<Session | null>,
 *   signOut(token: string): Promise<void>,
 * }} AuthProvider
 */

/** @returns {AuthProvider} */
export function createAuthProvider({ name, environment, host, databaseRequest }) {
  if (name === "guest") return createGuestProvider(databaseRequest);
  if (name !== "stub") {
    throw new Error("Configure AUTH_PROVIDER. Choose guest or the local development stub.");
  }
  if (environment === "production" || !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("AUTH_PROVIDER=stub requires a non-production API bound to a loopback address.");
  }
  return createLocalAuthProvider();
}
