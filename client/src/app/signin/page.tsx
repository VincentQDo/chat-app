"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-provider";

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [authError, setAuthError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setAuthError("");
    try {
      await signIn(String(fields.get("email")), String(fields.get("password")));
      router.replace("/chat/global");
    } catch (error) {
      setAuthError(error instanceof Error && !(error instanceof TypeError)
        ? error.message
        : "Could not reach the sign-in service. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-center text-3xl font-bold">Sign in</h1>
      <form className="grid gap-4" onSubmit={submit}>
        {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-sm underline">Forgot your password?</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
      <Link href="/signup" className="text-center text-sm underline">Sign up</Link>
    </main>
  );
}
