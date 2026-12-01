"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-provider";
import { fetchData } from "@/services/backend-service";

type Conversation = {
  roomId: string;
  peer: { id: string; displayName: string };
};

type ConversationsState = {
  conversations: Conversation[];
  loading: boolean;
  error: boolean;
  reload: () => void;
  startChat: (recipientId: string, signal: AbortSignal) => Promise<Conversation>;
};

const ConversationsContext = createContext<ConversationsState | null>(null);

export function useConversations() {
  const context = useContext(ConversationsContext);
  if (!context) throw new Error("useConversations requires a ConversationsProvider");
  return context;
}

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const { token, endSession } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState(false);
  const pendingList = useRef<AbortController>();

  const reload = useCallback(async () => {
    if (!token) return;
    pendingList.current?.abort();
    const request = new AbortController();
    pendingList.current = request;
    setLoading(true);
    try {
      const response = await fetchData("/conversations", token, { signal: request.signal, cache: "no-store" });
      if (response.status === 401) return endSession(token);
      if (!response.ok) throw new Error("Conversation list unavailable");
      const rooms: Conversation[] = await response.json();
      if (!request.signal.aborted) {
        setConversations(rooms);
        setError(false);
      }
    } catch {
      if (!request.signal.aborted) setError(true);
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [token, endSession]);

  useEffect(() => {
    void reload();
    return () => pendingList.current?.abort();
  }, [reload]);

  async function startChat(recipientId: string, signal: AbortSignal) {
    if (!token) throw new Error("Join the chat first.");
    const response = await fetchData("/conversations", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientId }),
      signal,
    });
    if (response.status === 401) {
      endSession(token);
      throw new Error("Your guest session has ended.");
    }
    if (response.status === 404) throw new Error("No guest found with that ID.");
    if (response.status === 400) throw new Error("Enter another guest’s ID.");
    if (!response.ok) throw new Error("Could not start this chat. Try again.");
    const conversation: Conversation = await response.json();
    if (!signal.aborted) {
      // A list request started before creation may still be in flight.
      pendingList.current?.abort();
      setConversations(rooms => [conversation, ...rooms.filter(room => room.roomId !== conversation.roomId)]);
      void reload();
    }
    return conversation;
  }

  return (
    <ConversationsContext.Provider value={{ conversations, loading, error, reload, startChat }}>
      {children}
    </ConversationsContext.Provider>
  );
}
