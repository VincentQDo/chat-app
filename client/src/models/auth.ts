export interface AuthUser {
  id: string;
  displayName: string;
  email?: string;
}

export interface Session {
  user: AuthUser;
  expiresAt: number;
}

export interface AuthenticatedSession extends Session {
  token: string;
}
