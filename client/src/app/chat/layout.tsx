"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import AppSidebar from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { CompactProvider } from "@/lib/compact-provider";
import { useAuth } from "@/lib/auth-provider";

export default function GlobalChatLayout({ children }: { children: ReactNode }) {
  const { status, retry } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed-out") router.replace("/signin");
  }, [router, status]);

  if (status === "error") {
    return (
      <div className="grid justify-items-center gap-4 p-6">
        <p role="alert">Could not check your session.</p>
        <Button onClick={retry}>Try again</Button>
      </div>
    );
  }
  if (status !== "signed-in") return <p className="p-6">Checking session…</p>;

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
