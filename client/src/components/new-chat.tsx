import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useConversations } from "@/lib/conversations-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";

export default function NewChat() {
  const router = useRouter();
  const { startChat } = useConversations();
  const { setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController>();

  useEffect(() => () => request.current?.abort(), []);

  function changeOpen(next: boolean) {
    if (!next) request.current?.abort();
    setPending(false);
    setError("");
    setOpen(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipientId = String(new FormData(event.currentTarget).get("recipientId") || "").trim();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    try {
      const conversation = await startChat(recipientId, controller.signal);
      if (controller.signal.aborted) return;
      setOpen(false);
      setOpenMobile(false);
      router.push(`/chat/dm/${encodeURIComponent(conversation.roomId)}`);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error && !(reason instanceof TypeError)
          ? reason.message : "Could not reach the chat service. Try again.");
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <SidebarMenuButton className="text-base">New Chat <PlusIcon /></SidebarMenuButton>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New direct message</DialogTitle>
          <DialogDescription>Ask the other guest to share their guest ID from their profile menu.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-2">
            <Label htmlFor="recipient-id">Recipient guest ID</Label>
            <Input id="recipient-id" name="recipientId" autoCapitalize="none" autoComplete="off" spellCheck={false} required />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending}>{pending ? "Opening chat…" : "Start chat"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
