import { notFound } from "next/navigation";
import ChatRoom from "@/components/chat-room";
import { isMockMode } from "@/lib/client-mode";

export default function DirectChat({ params }: { params: { roomId: string } }) {
  if (isMockMode || params.roomId === "global") notFound();
  return <ChatRoom key={params.roomId} roomId={params.roomId} />;
}
