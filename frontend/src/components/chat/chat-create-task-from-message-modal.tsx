import { FormEvent, useEffect, useState } from "react";
import { ListTodo } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChatModal, chatFieldControl, chatFieldLabel } from "@/components/chat/chat-modal";
import { PRIORITY_LABEL, type TaskPriority } from "@/lib/design-tokens";
import { toast } from "sonner";

type ChatUser = { id: string; fullName: string; email: string };

type Props = {
  open: boolean;
  messageId: string | null;
  defaultTitle: string;
  contacts: ChatUser[];
  myUserId: string;
  onClose: () => void;
  onCreated: () => void;
};

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export function ChatCreateTaskFromMessageModal({
  open,
  messageId,
  defaultTitle,
  contacts,
  myUserId,
  onClose,
  onCreated,
}: Props) {
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<string>("MEDIUM");
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle.slice(0, 191));
    setAssigneeId("");
    setProjectId("");
    setDueDate("");
    setPriority("MEDIUM");
    void (async () => {
      const res = await apiFetch("/api/projects", { credentials: "include", cache: "no-store" });
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        setProjects(
          (json.data as Array<{ id: string; name: string }>).map((p) => ({ id: p.id, name: p.name })),
        );
      }
    })();
  }, [open, defaultTitle]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!messageId || !title.trim()) {
      toast.error("Add a task title");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/chat/messages/${encodeURIComponent(messageId)}/create-task`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          assigneeId: assigneeId || null,
          projectId: projectId || null,
          dueDate: dueDate || null,
          priority,
        }),
      });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.message ?? "Could not create task");
      const taskId = json.data?.task?.id as string | undefined;
      if (!taskId) throw new Error("Invalid response");
      toast.success("Task created from message");
      onCreated();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create task");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ChatModal
      open={open}
      onClose={onClose}
      title="Create task from message"
      description="A task card will appear in this chat"
      icon={<ListTodo className="h-4 w-4" aria-hidden />}
      className="max-w-md sm:max-w-md"
    >
      <form onSubmit={onSubmit} className="space-y-4 overflow-y-auto p-5">
        <div>
          <label htmlFor="chat-task-title" className={chatFieldLabel}>Title</label>
          <Input id="chat-task-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={191} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="chat-task-assignee" className={chatFieldLabel}>Assignee</label>
            <select
              id="chat-task-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={chatFieldControl}
            >
              <option value="">Unassigned</option>
              {myUserId ? <option value={myUserId}>Me</option> : null}
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="chat-task-priority" className={chatFieldLabel}>Priority</label>
            <select
              id="chat-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={chatFieldControl}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p as TaskPriority]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="chat-task-project" className={chatFieldLabel}>Project</label>
          <select
            id="chat-task-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={chatFieldControl}
          >
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="chat-task-due" className={chatFieldLabel}>Due</label>
          <Input id="chat-task-due" type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="flex gap-2 pt-1">
          <Button type="button" variant="ghost" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting} className="flex-1 bg-hop-forest text-white">
            {submitting ? "Creating…" : "Create task"}
          </Button>
        </div>
      </form>
    </ChatModal>
  );
}
