import type { AuthenticatedSession, Session } from "@/models/auth";
import { fetchData } from "./backend-service";

export async function joinGuest(username: string): Promise<AuthenticatedSession> {
  const response = await fetchData("/auth/guest", undefined, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
  });
  if (response.status === 400) throw new Error("Choose a username between 1 and 40 characters.");
  if (!response.ok) throw new Error("Chat is unavailable. Try again.");
  return response.json();
}

export async function restoreSession(token: string, signal: AbortSignal): Promise<Session | null> {
  const response = await fetchData("/auth/session", token, { signal, cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not check your session.");
  return response.json();
}

export async function signOut(token: string): Promise<void> {
  const response = await fetchData("/auth/sign-out", token, { method: "POST" });
  if (!response.ok) throw new Error("Could not sign out. Try again.");
}
