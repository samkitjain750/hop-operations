import { useMemo, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  Bell,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Info,
  ListTodo,
  RefreshCw,
  Search,
  Settings2,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { apiFetch, apiJson } from "@/lib/api";
import {
  countInboxByFilter,
  groupInboxByTimeline,
  groupInboxMessages,
  INBOX_PRIORITY_STYLES,
  matchesInboxFilter,
  resolveInboxHrefFromContent,
  type InboxFilter,
  type InboxGroup,
  type InboxMessage,
  type InboxPriority,
} from "@/lib/chat/inbox";
import { formatDateTimeMedium, formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type ChatInboxViewProps = {
  messages: InboxMessage[];
  unreadCount: number;
  loading?: boolean;
  onRefresh: () => void;
  onOpenHref: (href: string) => void;
  onCountsChange?: (counts: { inboxUnread: number; chatsUnread?: number }) => void;
};

const FILTER_TABS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "task", label: "Tasks" },
  { id: "project", label: "Projects" },
  { id: "mention", label: "Mentions" },
  { id: "system", label: "System" },
];

function PriorityIcon({ priority, className }: { priority: InboxPriority; className?: string }) {
  const props = { className: cn("h-5 w-5", className) };
  if (priority === "overdue") return <XCircle {...props} />;
  if (priority === "due_soon") return <AlertTriangle {...props} />;
  if (priority === "mention") return <AtSign {...props} />;
  if (priority === "project") return <Briefcase {...props} />;
  if (priority === "completed") return <CheckCircle2 {...props} />;
  if (priority === "default") return <Settings2 {...props} />;
  return <Info {...props} />;
}

function InboxNotificationCard({
  group,
  onOpen,
  onMarkRead,
  onDismiss,
}: {
  group: InboxGroup;
  onOpen: (group: InboxGroup) => void;
  onMarkRead: (ids: string[]) => void;
  onDismiss: (ids: string[]) => void;
}) {
  const style = INBOX_PRIORITY_STYLES[group.priority];
  const title = group.count > 1 ? `${group.title} (${group.count})` : group.title;

  return (
    <article className="rounded-xl border border-hop-ink/10 bg-hop-white p-4 shadow-sm">
      <div className="flex gap-3">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", style.badge)}>
          <PriorityIcon priority={group.priority} className={style.icon} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-[15px] font-semibold leading-snug text-hop-ink">{title}</h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={cn("border-0 text-xs font-medium", style.badge)}>
                  {style.label}
                </Badge>
                {group.category === "task" ? (
                  <span className="inline-flex items-center gap-1 text-xs text-hop-slate">
                    <ListTodo className="h-3 w-3" /> Task
                  </span>
                ) : null}
              </div>
            </div>
            <time className="shrink-0 text-xs tabular-nums text-hop-slate">{formatTime(group.createdAt)}</time>
          </div>
          {group.description ? (
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-hop-slate">{group.description}</p>
          ) : null}
          <p className="mt-2 text-xs text-hop-slate">{formatDateTimeMedium(group.createdAt)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8 max-lg:h-10 bg-hop-forest text-xs hover:bg-hop-forest"
              onClick={() => onOpen(group)}
            >
              Open
              <ExternalLink className="ml-1 h-3 w-3" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 max-lg:h-10 text-xs text-hop-slate hover:text-hop-ink"
              onClick={() => onMarkRead(group.messageIds)}
            >
              Mark read
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 max-lg:h-10 text-xs text-hop-slate hover:text-hop-ink"
              onClick={() => onDismiss(group.messageIds)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function ChatInboxView({
  messages,
  unreadCount,
  loading,
  onRefresh,
  onOpenHref,
  onCountsChange,
}: ChatInboxViewProps) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [clearReadOpen, setClearReadOpen] = useState(false);

  const filterCounts = useMemo(() => countInboxByFilter(messages), [messages]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupInboxMessages(messages).filter((g) => {
      if (!matchesInboxFilter({ category: g.category }, filter)) return false;
      if (!q) return true;
      return g.title.toLowerCase().includes(q) || g.description.toLowerCase().includes(q);
    });
  }, [messages, filter, search]);

  const timeline = useMemo(() => groupInboxByTimeline(filteredGroups), [filteredGroups]);

  async function markAllRead() {
    setBusy(true);
    const res = await apiFetch("/api/chat/inbox/read", { method: "POST", credentials: "include" });
    const json = (await res.json()) as { success?: boolean; data?: { chatsUnread?: number }; message?: string };
    setBusy(false);
    if (json?.success) {
      toast.success("All notifications marked as read");
      onCountsChange?.({ inboxUnread: 0, chatsUnread: json.data?.chatsUnread });
      onRefresh();
    } else {
      toast.error(json?.message ?? "Could not mark all as read");
    }
  }

  async function clearRead() {
    setBusy(true);
    const { body } = await apiJson<{ inboxUnread?: number; chatsUnread?: number }>("/api/chat/inbox/clear-read", { method: "POST", credentials: "include" });
    setBusy(false);
    if (body.success) {
      setClearReadOpen(false);
      toast.success("Cleared read notifications");
      onCountsChange?.({ inboxUnread: body.data?.inboxUnread ?? 0, chatsUnread: body.data?.chatsUnread });
      onRefresh();
    } else {
      toast.error(body.message ?? "Could not clear read notifications");
    }
  }

  async function patchMessages(ids: string[], patch: { dismissed?: boolean; read?: boolean }) {
    setBusy(true);
    for (const id of ids) {
      await apiJson(`/api/chat/inbox/messages/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(patch),
      });
    }
    setBusy(false);
    onRefresh();
  }

  const sections = (["Today", "Yesterday", "Earlier"] as const).filter((s) => timeline[s].length > 0);

  return (
    <>
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-hop-white">
      <div className="sticky top-0 z-10 shrink-0 border-b border-hop-ink/10 bg-hop-white px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg font-semibold text-hop-ink">Inbox</h1>
                {unreadCount > 0 ? (
                  <Badge className="rounded-full bg-hop-forest px-2 text-xs text-white">{unreadCount} unread</Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-hop-slate">Tasks, projects, mentions, and system alerts.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onRefresh()}>
                <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
                Refresh
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy || unreadCount === 0} onClick={() => void markAllRead()}>
                Mark all read
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setClearReadOpen(true)}>
                Clear read
              </Button>
            </div>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notifications…"
              className="h-10 rounded-xl pl-9"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-hop-slate hover:text-hop-ink"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <div className="hop-scrollbar-hidden flex gap-1.5 overflow-x-auto">
            {FILTER_TABS.map((tab) => {
              const count = filterCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "inline-flex h-8 max-lg:h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
                    filter === tab.id
                      ? "border-hop-forest bg-hop-forest text-white"
                      : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30",
                  )}
                >
                  {tab.label}
                  {count > 0 ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-xs tabular-nums",
                        filter === tab.id ? "bg-white/15 text-white" : "bg-hop-paper text-hop-slate",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="hop-scrollbar-hidden min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {loading && !messages.length ? (
            <div className="flex flex-col items-center justify-center py-24 text-hop-slate">
              <RefreshCw className="mb-3 h-5 w-5 animate-spin" aria-hidden />
              <p className="text-sm">Loading notifications…</p>
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-hop-ink/15 py-16 text-sm text-hop-slate">
              <Bell className="h-5 w-5 text-hop-slate" />
              You&apos;re all caught up.
            </div>
          ) : (
            <>
              {sections.map((section) => (
                <section key={section}>
                  <h2 className="mb-3 text-xs font-medium text-hop-slate">{section}</h2>
                  <div className="space-y-3">
                    {timeline[section].map((group) => (
                      <InboxNotificationCard
                        key={group.key}
                        group={group}
                        onOpen={(g) => {
                          void (async () => {
                            const href = await resolveInboxHrefFromContent(g);
                            if (!href) {
                              toast.error("No linked page for this notification");
                              return;
                            }
                            onOpenHref(href);
                          })();
                        }}
                        onMarkRead={(ids) => void patchMessages(ids, { read: true, dismissed: true })}
                        onDismiss={(ids) => void patchMessages(ids, { dismissed: true })}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
    <ConfirmDeleteDialog
      open={clearReadOpen}
      onOpenChange={setClearReadOpen}
      title="Clear read notifications?"
      description="This removes all read notifications from your inbox. Unread items will stay."
      confirmLabel="Clear read"
      confirming={busy}
      onConfirm={clearRead}
    />
    </>
  );
}
