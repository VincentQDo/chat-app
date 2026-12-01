import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { NavUser } from "@/components/nav-user";
import NewChat from "@/components/new-chat";
import { useAuth } from "@/lib/auth-provider";
import { useConversations } from "@/lib/conversations-provider";

export default function AppSidebar() {
  const pathname = usePathname();
  const { token } = useAuth();
  const { conversations, error, reload } = useConversations();
  const { setOpenMobile } = useSidebar();
  const names = new Set(["Global Chat"]);
  const duplicates = new Set<string>();
  for (const { peer } of conversations) {
    if (names.has(peer.displayName)) duplicates.add(peer.displayName);
    names.add(peer.displayName);
  }
  const links = [
    { href: "/chat/global", name: "Global Chat", guestId: undefined },
    ...conversations.map(({ roomId, peer }) => ({
      href: `/chat/dm/${encodeURIComponent(roomId)}`,
      name: duplicates.has(peer.displayName) ? `${peer.displayName} · ${peer.id.slice(0, 8)}` : peer.displayName,
      guestId: peer.id,
    })),
  ];

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <Link href="/chat/global" onClick={() => setOpenMobile(false)} className="p-1.5 text-lg font-semibold">
          Banterbox
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {token && (
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem><NewChat /></SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
        <SidebarGroup>
          <SidebarGroupLabel>Active Chats</SidebarGroupLabel>
          <SidebarMenu>
            {links.map(({ href, name, guestId }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild isActive={pathname === href} className="text-base">
                  <Link href={href} title={guestId} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                    <span className="truncate">{name}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
            {error && (
              <SidebarMenuItem>
                <p role="alert" className="px-2 text-sm">Could not load direct messages.</p>
                <SidebarMenuButton onClick={reload}>Try again</SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter><NavUser /></SidebarFooter>
    </Sidebar>
  );
}
