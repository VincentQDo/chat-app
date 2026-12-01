"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import SessionStatus from "@/components/session-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-provider";

export default function JoinChat() {
  const router = useRouter();
  const { joinGuest, status, retry } = useAuth();
  const [authError, setAuthError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (status === "signed-in") router.replace("/chat/global");
  }, [router, status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setAuthError("");
    try {
      await joinGuest(String(fields.get("username")));
    } catch (error) {
      setAuthError(error instanceof Error && !(error instanceof TypeError)
        ? error.message
        : "Could not reach the chat service. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (status !== "signed-out") return <SessionStatus failed={status === "error"} retry={retry} />;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-center text-3xl font-bold">Join the chat</h1>
      <form className="grid gap-4" onSubmit={submit}>
        {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
        <div className="grid gap-2">
          <Label htmlFor="username">Username</Label>
          <Input id="username" name="username" autoComplete="nickname" maxLength={40} required />
        </div>
        <Button type="submit" disabled={pending}>{pending ? "Joining…" : "Join chat"}</Button>
      </form>
    </main>
  );
}
