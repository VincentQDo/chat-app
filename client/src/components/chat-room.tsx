"use client";

import { Message, MessageStatus, WebsocketServerResponse } from "@/models/models";
import { useCallback, useEffect, useRef, useState, FormEvent, useLayoutEffect } from "react";
import { io, Socket } from "socket.io-client";
import { fetchData, getBackendBaseUrl } from "@/services/backend-service";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import AppMessage from "@/components/app-message";
import { Button } from "@/components/ui/button";
import { SendHorizontal } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import AppMessageLarge from "@/components/app-message-large";
import { cn } from "@/lib/utils";
import { useCompact } from "@/lib/compact-provider";
import { isMockMode } from "@/lib/client-mode";
import { mockMessages, mockTypingUsers } from "@/lib/mock-data";
import { useConversations } from "@/lib/conversations-provider";
import { useAuth } from "@/lib/auth-provider";

interface TypingUser {
  userId: string;
  displayName: string;
  roomId: string;
}

type Receipt = MessageStatus & { messageId: string };

function mergeMessages(history: Message[], current: Message[]) {
  const messages = new Map(history.map((message) => [message.messageId, message]));
  current.forEach((message) => messages.set(message.messageId, message));
  return Array.from(messages.values()).sort((a, b) => a.createdAt - b.createdAt);
}

function applyReceipts(messages: Message[], receipts: Receipt[]) {
  return messages.map((message) => {
    const updates = receipts.filter((receipt) => receipt.messageId === message.messageId);
    if (!updates.length) return message;
    const statuses = new Map(message.statuses?.map((status) => [status.userId, status]));
    updates.forEach((status) => statuses.set(status.userId, status));
    return { ...message, statuses: Array.from(statuses.values()) };
  });
}

export default function ChatRoom({ roomId }: { roomId: string }) {
  const { conversations, reload } = useConversations();
  const isGlobal = roomId === "global";
  const peer = conversations.find((conversation) => conversation.roomId === roomId)?.peer;
  const title = isGlobal ? "Global Chat" : peer?.displayName ?? "Direct message";
  const { user, token, endSession } = useAuth();
  const userId = user?.id;
  const [connectionError, setConnectionError] = useState("");
  const [sendError, setSendError] = useState("");
  const [userInput, setUserInput] = useState("");
  const [messages, setMessages] = useState<Message[]>(isMockMode ? mockMessages : []);
  const [numOfUnreadMessages, setNumOfUnreadMessages] = useState(0);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>(isMockMode ? mockTypingUsers : []);
  const isInputFocus = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const socket = useRef<Socket | null>(null);
  const [canSend, setCanSend] = useState(isMockMode);
  const joined = useRef(false);
  const isMobile = useIsMobile();
  const shouldScroll = useRef(true);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTyping = useRef(false);
  const { isCompact } = useCompact();

  const startTyping = () => {
    if (isMockMode) return;

    if (!isTyping.current && joined.current && socket.current?.connected) {
      isTyping.current = true;
      socket.current.emit("typing:start", { roomId });
    }
  };

  const stopTyping = useCallback(() => {
    if (isMockMode) {
      isTyping.current = false;
      return;
    }

    if (isTyping.current && socket.current) {
      isTyping.current = false;
      socket.current.emit("typing:stop", { roomId });
    }
  }, [roomId]);

  const handleTypingTimeout = () => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Using window.setTimeout to get a number type instead of NodeJS.Timeout
    // because we're in a dual environment (browser + Node)
    typingTimeoutRef.current = window.setTimeout(() => {
      stopTyping();
    }, 3000); // Stop typing indicator after 3 seconds of inactivity
  };

  const getCurrentRoomTypingUsers = () => {
    return typingUsers
      .filter(user => user.roomId === roomId && user.userId !== userId)
      .map(user => user.displayName);
  };

  const renderTypingIndicator = () => {
    const currentTypingUsers = getCurrentRoomTypingUsers();

    if (currentTypingUsers.length === 0) return null;

    let typingText = "";
    if (currentTypingUsers.length === 1) {
      typingText = `${currentTypingUsers[0]} is typing...`;
    } else if (currentTypingUsers.length === 2) {
      typingText = `${currentTypingUsers[0]} and ${currentTypingUsers[1]} are typing...`;
    } else {
      typingText = `${currentTypingUsers.length} people are typing...`;
    }

    return (
      <div className="px-4 py-2 text-sm text-muted-foreground italic">
        {typingText}
        <span className="inline-flex ml-1">
          <span className="animate-bounce">.</span>
          <span className="animate-bounce" style={{ animationDelay: "0.1s" }}>.</span>
          <span className="animate-bounce" style={{ animationDelay: "0.2s" }}>.</span>
        </span>
      </div>
    );
  };

  useLayoutEffect(() => {
    if (messagesContainerRef.current && shouldScroll.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, typingUsers]);

  function markUnreadAsRead() {
    if (!userId) return;
    const unread = messages.filter((message) => message.userId !== userId &&
      !message.statuses?.some((status) => status.userId === userId && status.status === "read"));
    if (!unread.length) return;

    if (isMockMode) {
      const receipts = unread.map((message): Receipt => ({
        messageId: message.messageId, userId, status: "read", updatedAt: Date.now(),
      }));
      setMessages((current) => applyReceipts(current, receipts));
    } else if (joined.current && socket.current?.connected) {
      for (let offset = 0; offset < unread.length; offset += 100) {
        const statuses = unread.slice(offset, offset + 100).map(({ messageId }) => ({ messageId }));
        socket.current.emit("read", { roomId, statuses });
      }
    }
  }

  const onInputFocus = () => {
    document.title = "Nothing New";
    isInputFocus.current = true
    setNumOfUnreadMessages(0)
    markUnreadAsRead();
  }

  const onInputBlur = () => {
    isInputFocus.current = false
    stopTyping(); // Stop typing when input loses focus
  }

  useEffect(() => {
    if (numOfUnreadMessages === 0) {
      document.title = `Nothing new`
    } else {
      document.title = `(${numOfUnreadMessages}) New!`
    }
  }, [numOfUnreadMessages])

  useEffect(() => {
    if (!token || !userId) return;

    const connection = io(getBackendBaseUrl(), { auth: { token }, autoConnect: false });
    socket.current = connection;
    let historyRequest: AbortController | undefined;
    let active = true;

    const loadHistory = async () => {
      historyRequest?.abort();
      const request = new AbortController();
      historyRequest = request;
      try {
        const path = isGlobal ? "/globalmessages" : `/conversations/${encodeURIComponent(roomId)}/messages`;
        const response = await fetchData(path, token, { signal: request.signal });
        if (request.signal.aborted) return;
        if (response.status === 401) return endSession(token);
        if (!response.ok) throw new Error("History unavailable");
        const history: Message[] = await response.json();
        if (!request.signal.aborted) setMessages((current) => mergeMessages(history, current));
      } catch {
        if (!request.signal.aborted) setConnectionError("Could not load message history.");
      }
    };

    connection.on("conversations:changed", reload);
    connection.on("connect", () => {
      reload();
      connection.timeout(5000).emit("join:room", { roomId }, (error: Error | null, result?: { error: string | null }) => {
        if (!active || !connection.connected) return;
        if (error || !result || result.error) {
          setConnectionError(result?.error || "Could not join the chat.");
          return;
        }
        joined.current = true;
        setCanSend(true);
        setConnectionError("");
        void loadHistory();
      });
    });

    connection.on("message", ({ message }: WebsocketServerResponse) => {
      if (!message || (message.roomId ?? "global") !== roomId) return;
      setMessages((current) => mergeMessages([message], current));
      if (isInputFocus.current) {
        connection.emit("read", { roomId, statuses: [{ messageId: message.messageId }] });
        return;
      }
      setNumOfUnreadMessages((count) => count + 1);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("New Message", { body: message.content });
      }
    });

    const onReceipt = (event: { roomId?: string; success: { statuses: Receipt[] } }) => {
      if ((event.roomId ?? "global") !== roomId) return;
      setMessages((current) => applyReceipts(current, event.success.statuses));
    };
    connection.on("delivered", onReceipt);
    connection.on("read", onReceipt);

    connection.on("typing:start", (data: TypingUser) => {
      if (data.roomId !== roomId) return;
      setTypingUsers((current) => current.some((user) => user.userId === data.userId)
        ? current : [...current, data]);
    });
    connection.on("typing:stop", (data: TypingUser) => {
      if (data.roomId !== roomId) return;
      setTypingUsers((current) => current.filter((user) => user.userId !== data.userId));
    });
    connection.on("session:ended", () => endSession(token));
    connection.on("connect_error", (error: Error & { data?: { code?: string } }) => {
      if (error.data?.code === "UNAUTHENTICATED") endSession(token);
      else setConnectionError("Could not connect to chat.");
    });
    connection.on("disconnect", () => {
      if (!active) return;
      joined.current = false;
      setCanSend(false);
      historyRequest?.abort();
      isTyping.current = false;
      setTypingUsers([]);
      setConnectionError("Disconnected from chat.");
    });
    connection.connect();

    return () => {
      active = false;
      joined.current = false;
      historyRequest?.abort();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      connection.disconnect();
      socket.current = null;
    };
  }, [token, userId, endSession, roomId, isGlobal, reload]);

  function handleSendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!user || !userInput.trim()) return;
    const connection = socket.current;
    if (!isMockMode && (!connection?.connected || !joined.current)) {
      setSendError("Connect to chat before sending.");
      return;
    }

    stopTyping();
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    const content = userInput;
    const optimisticMessage: Message = {
      messageId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      userId: user.id,
      authorDisplayName: user.displayName,
      content,
      contentType: "text",
      createdAt: Date.now(),
      roomId,
      status: "sent",
    };
    setMessages((current) => [...current, optimisticMessage]);
    setUserInput("");
    setSendError("");
    shouldScroll.current = true;

    connection?.timeout(10000).emit("message", { roomId, content }, (error: Error | null, result?: WebsocketServerResponse) => {
      const saved = result?.message;
      setMessages((current) => {
        const remaining = current.filter((message) => message.messageId !== optimisticMessage.messageId);
        return saved ? mergeMessages([saved], remaining) : remaining;
      });
      if (error || !saved) {
        setUserInput((current) => current || content);
        setSendError(result?.error || "Could not confirm the message was saved.");
      }
    });
  }

  const handleMessageScrolling = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    // If the user is within 100px of the bottom, consider it "at the bottom"
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 100;
    shouldScroll.current = isAtBottom;
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setUserInput(value);

    // Handle typing indicator
    if (value.trim() && !isTyping.current) {
      startTyping();
    } else if (!value.trim() && isTyping.current) {
      stopTyping();
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      return;
    }

    // Reset typing timeout
    if (value.trim()) {
      handleTypingTimeout();
    }

    // Auto-resize
    const textarea = e.target
    textarea.style.height = "auto"
    textarea.style.height = textarea.scrollHeight + "px"
  }

  function handleKeyDownEvent(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    // Send message on Enter (without Shift) on desktop. Allow Shift+Enter to insert a newline on desktop.
    if (!isMobile && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSendMessage();
      return;
    }

    // Allow Escape to blur the textarea (exit input mode)
    if (event.key === "Escape") {
      (event.target as HTMLTextAreaElement).blur();
      onInputBlur();
    }
  }

  return (
    <>
      <header className='p-2 flex flex-shrink-0 justify-between'>
        <div className='flex items-center'>
          <SidebarTrigger></SidebarTrigger>
          <h1 className='text-lg font-semibold'>{title}</h1>
        </div>
      </header>
      <Separator className="flex-shrink-0" />

        {/* Messages container - this will be scrollable and take up remaining space */}
        <div className={cn("flex-1 overflow-y-auto p-4 min-h-0", { "space-y-4": !isCompact })} ref={messagesContainerRef} onScroll={handleMessageScrolling}>
          {isCompact ?
            messages.map((msg) => (
              <AppMessage
                key={msg.messageId}
                message={msg}
              />
            )) :
            messages.map((msg) => (
              <AppMessageLarge
                key={msg.messageId}
                message={msg}
              />
            ))}

        {/* Typing indicator */}
        {renderTypingIndicator()}
      </div>

      {/* Input footer - this will stick to the bottom */}
      <footer className='p-4 w-full flex-shrink-0 bg-background'>
        {(sendError || connectionError) && <p role="status" className="mb-2 text-sm text-muted-foreground">{sendError || connectionError}</p>}
        <form onSubmit={handleSendMessage} className='flex gap-2'>
          <Textarea
            ref={textareaRef}
            maxLength={2000}
            value={userInput}
            onChange={handleInputChange}
            onKeyDown={handleKeyDownEvent}
            onBlur={onInputBlur}
            onFocus={onInputFocus}
            placeholder="Type your message here..."
            className='w-full text-base resize-none rounded-md p-2 min-h-[2.5rem] max-h-32 overflow-y-auto'
            rows={isMobile ? 1 : 3}
            name='message'
          />
          <Button
            type="submit"
            size="icon"
            className="self-end flex-shrink-0 h-8 w-8 rounded-full p-0"
            disabled={!canSend || !userInput.trim()}
            aria-label="Send message"
          >
            <SendHorizontal />
          </Button>
        </form>
      </footer>
    </>
  );
}
