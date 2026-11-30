import Link from "next/link";

export default function Home() {
  return (
    <main>
      <ul>
        <li>
          <Link href="/chat/global">Go to Chat</Link>
        </li>
      </ul>
    </main>
  );
}
