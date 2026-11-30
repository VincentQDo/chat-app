import Link from "next/link";

export default function ForgotPassword() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Reset password</h1>
      <p>Password reset is currently unavailable.</p>
      <Link href="/signin" className="underline">Back to sign in</Link>
    </main>
  );
}
