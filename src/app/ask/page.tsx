import { AppShell } from "@/components/AppShell";
import { ChatApp } from "@/components/ChatApp";

export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  return (
    <AppShell current="/ask" fill>
      <ChatApp initialQuestion={params.q ?? ""} />
    </AppShell>
  );
}
