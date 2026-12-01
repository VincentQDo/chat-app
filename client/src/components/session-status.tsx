import { Button } from "@/components/ui/button";

export default function SessionStatus({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <p className="p-6">Checking session…</p>;

  return (
    <div className="grid justify-items-center gap-4 p-6">
      <p role="alert">Could not check your session.</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
