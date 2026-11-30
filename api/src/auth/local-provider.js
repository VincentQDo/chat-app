import { randomBytes } from "node:crypto";

export const localUsers = [
  { id: "local-alex", displayName: "Alex Rivera", email: "alex@example.test" },
  { id: "local-maya", displayName: "Maya Chen", email: "maya@example.test" },
];
const localPassword = "local-chat";
const sessionDuration = 8 * 60 * 60 * 1000;

export function createLocalAuthProvider({ now = Date.now } = {}) {
  const sessions = new Map();

  return {
    async signIn({ email, password }) {
      if (typeof email !== "string" || password !== localPassword) return null;
      const user = localUsers.find((account) => account.email === email.trim().toLowerCase());
      if (!user) return null;

      for (const [token, session] of sessions) {
        if (session.expiresAt <= now()) sessions.delete(token);
      }
      const token = randomBytes(32).toString("base64url");
      const session = { user, expiresAt: now() + sessionDuration };
      sessions.set(token, session);
      return { token, ...session };
    },

    async resolveSession(token) {
      const session = sessions.get(token);
      if (session && session.expiresAt > now()) return session;
      sessions.delete(token);
      return null;
    },

    async signOut(token) {
      sessions.delete(token);
    },
  };
}
