import { FormEvent, useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, Shield, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, apiJson } from "@/lib/api";
import { formatDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type AdminChannel = {
  id: string;
  name: string;
  slug: string | null;
  postPolicy: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
  memberCount: number;
  messageCount: number;
};

type ModerationLog = {
  id: string;
  action: string;
  createdAt: string;
  actorName?: string | null;
  conversationName?: string | null;
  targetName?: string | null;
};

type ChatAdminPanelProps = {
  open: boolean;
  onClose: () => void;
  onRefresh: () => void;
};

function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function ChatAdminPanel({ open, onClose, onRefresh }: ChatAdminPanelProps) {
  const [tab, setTab] = useState<"channels" | "activity">("channels");
  const [loading, setLoading] = useState(false);
  const [channels, setChannels] = useState<AdminChannel[]>([]);
  const [activity, setActivity] = useState<ModerationLog[]>([]);
  const [announceName, setAnnounceName] = useState("");
  const [announceDescription, setAnnounceDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [channelsRes, activityRes] = await Promise.all([
        apiJson<{ channels: AdminChannel[] }>("/api/chat/admin/conversations"),
        apiJson<{ activity: ModerationLog[] }>("/api/chat/admin/activity?limit=40"),
      ]);
      if (channelsRes.body.success && channelsRes.body.data) setChannels(channelsRes.body.data.channels);
      if (activityRes.body.success && activityRes.body.data) setActivity(activityRes.body.data.activity);
    } catch {
      toast.error("Failed to load admin data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function updatePolicy(channel: AdminChannel, postPolicy: AdminChannel["postPolicy"]) {
    const res = await apiFetch(`/api/chat/admin/conversations/${channel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ postPolicy }),
    });
    const body = await res.json();
    if (body.success) {
      setChannels((list) => list.map((c) => (c.id === channel.id ? { ...c, postPolicy } : c)));
      toast.success("Channel permissions updated");
      onRefresh();
    } else {
      toast.error(body.message ?? "Update failed");
    }
  }

  async function createAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!announceName.trim()) return;
    setCreating(true);
    try {
      const res = await apiFetch("/api/chat/admin/conversations/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: announceName.trim(),
          description: announceDescription.trim() || null,
        }),
      });
      const body = await res.json();
      if (body.success) {
        toast.success("Announcement channel created");
        setAnnounceName("");
        setAnnounceDescription("");
        await load();
        onRefresh();
      } else {
        toast.error(body.message ?? "Create failed");
      }
    } finally {
      setCreating(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-hop-ink/40"
        aria-label="Close chat administration"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-admin-title"
        className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white shadow-lg"
      >
        <header className="flex items-start justify-between gap-3 border-b border-hop-ink/10 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hop-mint/35 text-hop-forest">
              <Shield className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 id="chat-admin-title" className="font-display text-lg font-bold tracking-tight text-hop-ink">
                Chat administration
              </h2>
              <p className="mt-0.5 text-sm text-hop-slate">Moderate channels, announcements, and permissions.</p>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" className="rounded-full text-hop-slate" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="flex gap-1.5 border-b border-hop-ink/10 px-5 py-3">
          {(
            [
              { id: "channels" as const, label: "Channels" },
              { id: "activity" as const, label: "Activity" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-sm font-medium transition-colors",
                tab === item.id
                  ? "border-hop-forest bg-hop-forest text-white"
                  : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-hop-slate" aria-hidden />
            </div>
          ) : tab === "channels" ? (
            <div className="space-y-5">
              <form
                onSubmit={createAnnouncement}
                className="rounded-xl border border-hop-ink/10 bg-hop-paper p-4"
              >
                <p className="flex items-center gap-1.5 text-sm font-medium text-hop-ink">
                  <Megaphone className="h-4 w-4 text-hop-forest" />
                  New announcement channel
                </p>
                <div className="mt-3 grid gap-2">
                  <Input
                    value={announceName}
                    onChange={(e) => setAnnounceName(e.target.value)}
                    placeholder="Channel name"
                    aria-label="Channel name"
                  />
                  <Input
                    value={announceDescription}
                    onChange={(e) => setAnnounceDescription(e.target.value)}
                    placeholder="Description (optional)"
                    aria-label="Description"
                  />
                </div>
                <Button type="submit" size="sm" className="mt-3" disabled={creating || !announceName.trim()}>
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create channel"}
                </Button>
              </form>

              <div className="space-y-2">
                {channels.map((channel) => (
                  <div
                    key={channel.id}
                    className="flex flex-col gap-3 rounded-xl border border-hop-ink/10 bg-hop-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-hop-ink">{channel.name}</p>
                      <p className="mt-0.5 text-xs text-hop-slate">
                        {countLabel(channel.memberCount, "member")} · {countLabel(channel.messageCount, "message")}
                      </p>
                    </div>
                    <label className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                      <span className="sr-only">Posting permission for {channel.name}</span>
                      <select
                        value={channel.postPolicy}
                        onChange={(e) => void updatePolicy(channel, e.target.value as AdminChannel["postPolicy"])}
                        className="h-9 w-full rounded-lg border border-hop-ink/12 bg-hop-white px-2.5 text-sm text-hop-ink outline-none focus-visible:border-hop-forest focus-visible:ring-1 focus-visible:ring-hop-forest/25 sm:w-auto"
                      >
                        <option value="OPEN">Open</option>
                        <option value="ADMINS_ONLY">Admins only</option>
                        <option value="ANNOUNCEMENTS">Announcements</option>
                      </select>
                    </label>
                  </div>
                ))}
                {!channels.length ? <p className="py-8 text-center text-sm text-hop-slate">No channels yet.</p> : null}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {activity.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-hop-ink/10 bg-hop-white px-4 py-3"
                >
                  <p className="text-sm text-hop-ink">
                    <span className="font-medium text-hop-forest">{log.actorName ?? "Admin"}</span> {log.action}
                    {log.conversationName ? (
                      <>
                        {" "}
                        in <span className="font-medium">{log.conversationName}</span>
                      </>
                    ) : null}
                    {log.targetName ? (
                      <>
                        {" "}
                        — <span className="text-hop-slate">{log.targetName}</span>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-hop-slate">{formatDateTime(log.createdAt)}</p>
                </div>
              ))}
              {!activity.length ? <p className="py-8 text-center text-sm text-hop-slate">No moderation activity yet.</p> : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
