import { ChatWorkspace } from "@/components/chat/chat-workspace";
import { PageShell } from "@/components/layout/page-shell";

export default function ChatPage() {
  return (
    <PageShell width="wide" fillViewport className="gap-0 pb-0">
      <ChatWorkspace />
    </PageShell>
  );
}
