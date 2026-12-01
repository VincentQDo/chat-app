"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { AuthUser } from "@/models/auth";
import { isMockMode } from "@/lib/client-mode";
import { mockCurrentUser } from "@/lib/mock-data";
import * as auth from "@/services/auth-service";

type AuthState =
  | { status: "loading" | "signed-out" | "error"; user: null; token?: undefined }
  | { status: "signed-in"; user: AuthUser; token?: string; expiresAt?: number };

type AuthContextType = AuthState & {
  joinGuest: (username: string) => Promise<void>;
  logOut: () => Promise<void>;
  endSession: (token: string) => void;
  retry: () => void;
};

const AuthContext = createContext<AuthContextType | null>(null);
const storageKey = "chat.guest";
const signedOut: AuthState = { status: "signed-out", user: null };
const mockSession: AuthState = { status: "signed-in", user: mockCurrentUser };

function readGuestToken(): string | null {
  try {
    const guest = JSON.parse(localStorage.getItem(storageKey) || "null");
    return typeof guest?.token === "string" ? guest.token : null;
  } catch {
    return null;
  }
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>(isMockMode ? mockSession : { status: "loading", user: null });
  const [attempt, setAttempt] = useState(0);
  const currentToken = useRef<string>();

  const endSession = useCallback((token: string) => {
    if (currentToken.current !== token) return;
    currentToken.current = undefined;
    if (readGuestToken() === token) localStorage.removeItem(storageKey);
    setState(signedOut);
  }, []);

  useEffect(() => {
    if (isMockMode) return;
    const token = readGuestToken();
    if (!token) {
      currentToken.current = undefined;
      setState(signedOut);
      return;
    }
    const controller = new AbortController();
    currentToken.current = token;
    setState({ status: "loading", user: null });
    auth.restoreSession(token, controller.signal).then((session) => {
      if (controller.signal.aborted || currentToken.current !== token) return;
      if (session) setState({ status: "signed-in", token, ...session });
      else endSession(token);
    }).catch(() => {
      if (!controller.signal.aborted && currentToken.current === token) {
        setState({ status: "error", user: null });
      }
    });
    return () => controller.abort();
  }, [attempt, endSession]);

  useEffect(() => {
    function syncGuest(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) {
        setAttempt(value => value + 1);
      }
    }
    window.addEventListener("storage", syncGuest);
    return () => window.removeEventListener("storage", syncGuest);
  }, []);

  useEffect(() => {
    if (state.status !== "signed-in") return;
    const token = state.token;
    const expiresAt = state.expiresAt;
    if (!token || !expiresAt) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const checkExpiry = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) endSession(token);
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2 ** 31 - 1));
    };
    checkExpiry();
    return () => clearTimeout(timer);
  }, [state, endSession]);

  async function joinGuest(username: string) {
    if (isMockMode) {
      setState(mockSession);
      return;
    }
    const session = await auth.joinGuest(username);
    try {
      localStorage.setItem(storageKey, JSON.stringify({ id: session.user.id, token: session.token }));
    } catch {
      // Release the session if this browser cannot keep its credential.
      await auth.signOut(session.token);
      throw new Error("Could not save your guest session. Allow site storage and try again.");
    }
    currentToken.current = session.token;
    setState({ status: "signed-in", ...session });
  }

  async function logOut() {
    if (isMockMode) {
      setState(signedOut);
      return;
    }
    const token = currentToken.current;
    if (!token) return;
    await auth.signOut(token);
    endSession(token);
  }

  return (
    <AuthContext.Provider value={{ ...state, joinGuest, logOut, endSession, retry: () => setAttempt((value) => value + 1) }}>
      {children}
    </AuthContext.Provider>
  );
}
