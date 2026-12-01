export interface Message {
  messageId: string;
  userId: string;
  authorPresenceId?: string;
  authorDisplayName?: string | null;
  content: string;
  contentType?: string;
  createdAt: number;
  editedAt?: number | null;
  isDeleted?: boolean;
  statuses?: Array<MessageStatus>;
  status?: "sent" | "delivered" | "read" | null;
  roomId?: string;
}

export interface MessageStatus {
  displayName?: string | null;
  userId: string;
  status: "sent" | "delivered" | "read";
  updatedAt?: number;
}

export interface AuthUser {
  id: string;
  displayName: string;
}

export interface Session {
  user: AuthUser;
  expiresAt: number;
}

export interface TypingUser {
  userId: string;
  displayName: string;
  roomId: string;
}

export interface Conversation {
  roomId: string;
  peer: AuthUser;
}
