import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ShareGuestId({ guestId, onClose }: { guestId: string; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState("");

  async function copyId() {
    try {
      await navigator.clipboard.writeText(guestId);
      setFeedback("Copied guest ID.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setFeedback("Copy the selected guest ID.");
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share guest ID</DialogTitle>
          <DialogDescription>Give this ID to someone who wants to message you.</DialogDescription>
        </DialogHeader>
        <Label htmlFor="share-guest-id">Your guest ID</Label>
        <Input id="share-guest-id" ref={input} readOnly value={guestId} onFocus={event => event.target.select()} />
        <Button onClick={copyId}>Copy ID</Button>
        {feedback && <p role="status" className="text-sm">{feedback}</p>}
      </DialogContent>
    </Dialog>
  );
}
