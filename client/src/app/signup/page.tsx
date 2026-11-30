import Link from "next/link";

export default function SignUp() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Sign up</h1>
      <p>Account registration is currently unavailable.</p>
      <Link href="/signin" className="underline">Back to sign in</Link>
    </main>
  );
}
