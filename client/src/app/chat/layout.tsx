"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import AppSidebar from "@/components/app-sidebar";
import SessionStatus from "@/components/session-status";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { CompactProvider } from "@/lib/compact-provider";
import { useAuth } from "@/lib/auth-provider";

export default function GlobalChatLayout({ children }: { children: ReactNode }) {
  const { status, retry } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed-out") router.replace("/signin");
  }, [router, status]);

  if (status !== "signed-in") return <SessionStatus failed={status === "error"} retry={retry} />;

  return (
    <SidebarProvider>
      <CompactProvider>
        <AppSidebar />
        <SidebarInset className="flex h-[calc(100dvh-1rem)] flex-col">
          {children}
        </SidebarInset>
      </CompactProvider>
    </SidebarProvider>
  );
}
