import { useEffect, useState } from "react";
import { BarChart3, Bell, FolderKanban, ListTodo, Plus, Smile } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { CHAT_STICKERS } from "@/lib/chat/stickers";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ChatModal, chatFieldControl } from "@/components/chat/chat-modal";

type Props = {
  conversationId: string | null;
  threadRootId?: string | null;
  disabled?: boolean;
  onSent: () => void;
};

export function ChatComposeExtras({ conversationId, threadRootId, disabled, onSent }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [reminderNote, setReminderNote] = useState("");
  const [shareKind, setShareKind] = useState<"task" | "project">("task");
  const [shareId, setShareId] = useState("");
  const [tasks, setTasks] = useState<Array<{ id: string; title: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!shareOpen) return;
    void (async () => {
      const [tRes, pRes] = await Promise.all([
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/projects", { credentials: "include", cache: "no-store" }),
      ]);
      const tJson = await tRes.json();
      const pJson = await pRes.json();
      if (tJson?.success && Array.isArray(tJson.data)) {
        setTasks((tJson.data as Array<{ id: string; title: string }>).slice(0, 40));
      }
      if (pJson?.success && Array.isArray(pJson.data)) {
        setProjects((pJson.data as Array<{ id: string; name: string }>).slice(0, 40));
      }
    })();
  }, [shareOpen]);

  async function post(path: string, body: Record<string, unknown>) {
    if (!conversationId) {
      toast.error("Select a conversation first");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ conversationId, threadRootId: threadRootId ?? undefined, ...body }),
      });
      let json: { success?: boolean; message?: string } | null = null;
      try {
        json = (await res.json()) as { success?: boolean; message?: string };
      } catch {
        json = null;
      }
      if (res.ok && json?.success) {
        onSent();
        setMenuOpen(false);
        setStickersOpen(false);
        setPollOpen(false);
        setReminderOpen(false);
        setShareOpen(false);
      } else {
        toast.error(json?.message ?? `Failed to send (${res.status})`);
      }
    } catch {
      toast.error("Network error while sending");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendSticker(emoji: string) {
    await post("/api/chat/messages/sticker", { emoji });
  }

  async function submitPoll() {
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || options.length < 2) {
      toast.error("Question and at least 2 options required");
      return;
    }
    await post("/api/chat/messages/poll", { question: pollQuestion.trim(), options });
    setPollQuestion("");
    setPollOptions(["", ""]);
  }

  async function submitReminder() {
    if (!reminderTitle.trim() || !reminderAt) {
      toast.error("Title and time required");
      return;
    }
    await post("/api/chat/messages/reminder", {
      title: reminderTitle.trim(),
      remindAt: new Date(reminderAt).toISOString(),
      note: reminderNote.trim() || null,
    });
    setReminderTitle("");
    setReminderAt("");
    setReminderNote("");
  }

  async function submitShare() {
    const id = shareId.trim();
    if (!id) return;
    if (shareKind === "task") await post("/api/chat/messages/share-task", { taskId: id });
    else await post("/api/chat/messages/share-project", { projectId: id });
    setShareId("");
  }

  return (
    <>
      <div className="relative">
        <Button
          type="button"
          variant="ghost"
          disabled={disabled || !conversationId}
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="More message types"
          className="size-10 shrink-0 rounded-lg text-chat-muted hover:bg-chat-hover hover:text-chat-fg aria-expanded:bg-chat-hover"
        >
          <Plus className={cn("h-5 w-5 transition", menuOpen && "rotate-45")} />
        </Button>
        <AnimatePresence>
          {menuOpen ? (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="absolute bottom-full left-0 z-30 mb-2 w-48 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white p-1 shadow-lg"
            >
              {[
                { key: "poll", label: "Poll", icon: BarChart3, action: () => { setPollOpen(true); setMenuOpen(false); } },
                { key: "sticker", label: "Sticker", icon: Smile, action: () => { setStickersOpen(true); setMenuOpen(false); } },
                { key: "reminder", label: "Reminder", icon: Bell, action: () => { setReminderOpen(true); setMenuOpen(false); } },
                { key: "share", label: "Share card", icon: ListTodo, action: () => { setShareOpen(true); setMenuOpen(false); } },
              ].map(({ key, label, icon: Icon, action }) => (
                <button
                  key={key}
                  type="button"
                  onClick={action}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-hop-ink hover:bg-hop-mint/25"
                >
                  <Icon className="h-4 w-4 text-hop-forest" aria-hidden />
                  {label}
                </button>
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <ChatModal open={stickersOpen} onClose={() => setStickersOpen(false)} title="Stickers" className="max-w-sm sm:max-w-sm">
        <div className="grid grid-cols-6 gap-2 p-5">
          {CHAT_STICKERS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={submitting}
              aria-label={`Send sticker ${emoji}`}
              className="rounded-xl p-2 text-2xl hover:bg-hop-mint/25"
              onClick={() => void sendSticker(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
      </ChatModal>

      <ChatModal open={pollOpen} onClose={() => setPollOpen(false)} title="Create poll" className="max-w-md sm:max-w-md">
          <div className="space-y-3 overflow-y-auto p-5">
            <Input
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Question"
              aria-label="Poll question"
            />
            {pollOptions.map((opt, i) => (
              <Input
                key={i}
                value={opt}
                onChange={(e) => {
                  const next = [...pollOptions];
                  next[i] = e.target.value;
                  setPollOptions(next);
                }}
                placeholder={`Option ${i + 1}`}
                aria-label={`Poll option ${i + 1}`}
              />
            ))}
            {pollOptions.length < 6 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setPollOptions([...pollOptions, ""])}>
                Add option
              </Button>
            ) : null}
            <Button type="button" className="w-full bg-hop-forest text-white" disabled={submitting} onClick={() => void submitPoll()}>
              Post poll
            </Button>
          </div>
      </ChatModal>

      <ChatModal open={reminderOpen} onClose={() => setReminderOpen(false)} title="Reminder card" className="max-w-md sm:max-w-md">
          <div className="space-y-3 overflow-y-auto p-5">
            <Input
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="Title"
              aria-label="Reminder title"
            />
            <Input
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
              aria-label="Remind at"
            />
            <Textarea
              value={reminderNote}
              onChange={(e) => setReminderNote(e.target.value)}
              placeholder="Note (optional)"
              aria-label="Reminder note"
              rows={2}
            />
            <Button type="button" className="w-full bg-hop-forest text-white" disabled={submitting} onClick={() => void submitReminder()}>
              Send reminder
            </Button>
          </div>
      </ChatModal>

      <ChatModal open={shareOpen} onClose={() => setShareOpen(false)} title="Share card" className="max-w-md sm:max-w-md">
          <div className="space-y-3 overflow-y-auto p-5">
            <div className="flex gap-1 rounded-lg bg-hop-paper p-0.5">
              {(["task", "project"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setShareKind(k); setShareId(""); }}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium capitalize",
                    shareKind === k ? "bg-hop-forest text-white" : "text-hop-slate",
                  )}
                >
                  {k === "task" ? <ListTodo className="h-3.5 w-3.5" /> : <FolderKanban className="h-3.5 w-3.5" />}
                  {k}
                </button>
              ))}
            </div>
            <select
              value={shareId}
              onChange={(e) => setShareId(e.target.value)}
              aria-label={`Select ${shareKind}`}
              className={chatFieldControl}
            >
              <option value="">Select {shareKind}…</option>
              {shareKind === "task"
                ? tasks.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))
                : projects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
            </select>
            <Button type="button" className="w-full bg-hop-forest text-white" disabled={submitting || !shareId} onClick={() => void submitShare()}>
              Share in chat
            </Button>
          </div>
      </ChatModal>
    </>
  );
}
