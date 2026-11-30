import type { AuthenticatedSession, Session } from "@/models/auth";
import { fetchData } from "./backend-service";

export async function signIn(email: string, password: string): Promise<AuthenticatedSession> {
  const response = await fetchData("/auth/sign-in", undefined, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (response.status === 401) throw new Error("Invalid email or password.");
  if (!response.ok) throw new Error("Sign-in is unavailable. Try again.");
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
