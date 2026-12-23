import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChatInboxView } from "@/components/chat/chat-inbox-view";
import { PageShell } from "@/components/layout/page-shell";
import { apiJson } from "@/lib/api";
import { bindChatSocket } from "@/lib/chat/socket";
import type { InboxMessage } from "@/lib/chat/inbox";
import { refreshInboxUnread, setInboxUnread } from "@/lib/use-inbox-unread";

/** Resolve a notification link to an in-app route and go there. */
function routeForHref(href: string): string | null {
  const target = href.trim();
  if (!target) return null;
  try {
    const url = new URL(target, window.location.origin);
    const qProject = url.searchParams.get("projectId");
    if (qProject && url.pathname.startsWith("/projects")) return `/projects/${qProject}`;
    const qTask = url.searchParams.get("taskId");
    if (qTask && url.pathname.startsWith("/tasks")) return `/tasks/${qTask}`;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return target.startsWith("/") ? target : `/${target}`;
  }
}

export default function InboxPage() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { body } = await apiJson<{ messages: InboxMessage[]; unreadCount: number }>("/api/chat/inbox?limit=120", {
      credentials: "include",
      cache: "no-store",
    });
    setLoading(false);
    if (body.success && body.data) {
      setMessages(body.data.messages ?? []);
      const next = body.data.unreadCount ?? 0;
      setUnreadCount(next);
      setInboxUnread(next);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => bindChatSocket({ onInbox: () => void load() }), [load]);

  return (
    <PageShell width="wide" fillViewport className="gap-0 pb-0">
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
        <ChatInboxView
          messages={messages}
          unreadCount={unreadCount}
          loading={loading}
          onRefresh={() => {
            void load();
            refreshInboxUnread();
          }}
          onOpenHref={(href) => {
            const route = routeForHref(href);
            if (route) navigate(route);
          }}
          onCountsChange={({ inboxUnread }) => {
            setUnreadCount(inboxUnread);
            setInboxUnread(inboxUnread);
          }}
        />
      </div>
    </PageShell>
  );
}
