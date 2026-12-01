import type { Session } from '#lib/types.ts';

declare global {
  namespace App {
    interface Locals {
      getSession: () => Promise<{ session: Session | null; sessionError: boolean }>;
    }
  }
}

export {};
