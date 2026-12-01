"use client"

import {
  ChevronsUpDown,
  LogOut,
  Share2,
} from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import ShareGuestId from "@/components/share-guest-id";
import { useState } from "react";
import { useAuth } from "@/lib/auth-provider";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";
import { useCompact } from "@/lib/compact-provider";

export function NavUser() {
  const { isMobile } = useSidebar();
  const { user, token, logOut } = useAuth();
  const [shareOpen, setShareOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogOut() {
    setLogoutError("");
    try {
      await logOut();
    } catch {
      setLogoutError("Could not sign out. Try again.");
    }
  }
  const { isCompact, setIsCompact } = useCompact();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user?.displayName ?? "N/A"}</span>
                {user?.email && <span className="truncate text-xs">{user.email}</span>}
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="start"
            onCloseAutoFocus={event => { if (shareOpen) event.preventDefault(); }}
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex flex-col gap-4 px-1 py-1.5 text-left text-sm">
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user?.displayName ?? "N/A"}</span>
                  {user?.email && <span className="truncate text-xs">{user.email}</span>}
                </div>
                <div className='flex items-center space-x-2'>
                  <Label htmlFor="compact-mode">Compact Mode</Label>
                  <Switch checked={isCompact} onCheckedChange={setIsCompact} id="compact-mode" />
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {token && (
              <DropdownMenuItem className="gap-2" onSelect={() => setShareOpen(true)}>
                <Share2 size={16} className="text-muted-foreground" />
                Share guest ID
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className="gap-2" onClick={handleLogOut}>
              <LogOut size={16} className="text-muted-foreground" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {shareOpen && user && <ShareGuestId guestId={user.id} onClose={() => setShareOpen(false)} />}
        {logoutError && <p role="alert" className="px-2 text-sm">{logoutError}</p>}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
