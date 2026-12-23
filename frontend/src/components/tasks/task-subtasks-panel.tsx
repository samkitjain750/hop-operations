import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { Check, Clock3, MoreHorizontal, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { SubtaskTimeInput } from "@/components/tasks/task-time-input";
import { formatDateTimeShort } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/ui-helpers";

export type Subtask = {
  id: string;
  taskId: string;
  title: string;
  isDone: boolean;
  timeTakenMinutes: number;
  createdAt?: string;
  createdById?: string | null;
  createdBy?: { id: string; fullName: string; avatarUrl?: string | null } | null;
};

export function formatMinutes(total: number) {
  if (total <= 0) return "0m";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatAddedAt(value?: string) {
  return formatDateTimeShort(value);
}

type TaskWithSubtasks = {
  id: string;
  timeTakenMinutes?: number;
  subtasks?: Subtask[];
};

export function TaskSubtasksPanel({
  task,
  onTaskUpdated,
}: {
  task: TaskWithSubtasks;
  onTaskUpdated: (task: TaskWithSubtasks) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [subtaskToDelete, setSubtaskToDelete] = useState<Subtask | null>(null);
  const [deletingSubtask, setDeletingSubtask] = useState(false);
  const [editingSubtask, setEditingSubtask] = useState<Subtask | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTime, setEditTime] = useState("0");
  const [savingEdit, setSavingEdit] = useState(false);
  const subtasks = task.subtasks ?? [];

  async function applyTaskFromResponse(body: { success?: boolean; data?: { task?: TaskWithSubtasks } }) {
    if (body?.success && body.data?.task) {
      onTaskUpdated(body.data.task);
    }
  }

  function openEditSubtask(subtask: Subtask) {
    setEditingSubtask(subtask);
    setEditTitle(subtask.title);
    setEditTime(String(subtask.timeTakenMinutes));
  }

  async function addSubtask() {
    const title = newTitle.trim();
    if (!title) return;
    setAdding(true);
    try {
      const res = await apiFetch("/api/tasks/subtasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ taskId: task.id, title }),
      });
      const body = await res.json();
      await applyTaskFromResponse(body);
      setNewTitle("");
    } finally {
      setAdding(false);
    }
  }

  async function updateSubtask(
    subtaskId: string,
    data: Partial<{ title: string; isDone: boolean; timeTakenMinutes: number }>,
  ) {
    const res = await apiFetch("/api/tasks/subtasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: subtaskId, ...data }),
    });
    const body = await res.json();
    await applyTaskFromResponse(body);
    return Boolean(body.success);
  }

  async function confirmDeleteSubtask() {
    if (!subtaskToDelete) return;
    setDeletingSubtask(true);
    try {
      const res = await apiFetch(`/api/tasks/subtasks?id=${subtaskToDelete.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = await res.json();
      await applyTaskFromResponse(body);
      setSubtaskToDelete(null);
    } finally {
      setDeletingSubtask(false);
    }
  }

  async function saveSubtaskEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editingSubtask) return;
    const title = editTitle.trim();
    if (!title) return;
    setSavingEdit(true);
    try {
      const ok = await updateSubtask(editingSubtask.id, {
        title,
        timeTakenMinutes: Math.max(0, Number(editTime) || 0),
      });
      if (ok) setEditingSubtask(null);
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <>
      <div className="mt-4 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
        <div className="flex items-center justify-between gap-3 border-b border-hop-ink/10 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-hop-ink">Subtasks</p>
            <p className="text-xs text-hop-slate">{subtasks.length} item{subtasks.length === 1 ? "" : "s"}</p>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-hop-ink/10 bg-hop-paper px-2.5 py-1.5 text-xs text-hop-slate">
            <Clock3 className="h-3.5 w-3.5 text-hop-forest" />
            <span>Total</span>
            <span className="font-medium text-hop-ink">{formatMinutes(task.timeTakenMinutes ?? 0)}</span>
          </div>
        </div>

        <ul className="divide-y divide-hop-ink/8">
          {subtasks.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-hop-slate">No subtasks yet. Add the first one below.</li>
          ) : (
            subtasks.map((st) => (
              <li
                key={st.id}
                className={cn(
                  "group flex items-start gap-3 px-3 py-3 transition-colors hover:bg-hop-paper",
                  st.isDone && "opacity-80",
                )}
              >
                <button
                  type="button"
                  aria-label={st.isDone ? "Mark incomplete" : "Mark complete"}
                  onClick={() => void updateSubtask(st.id, { isDone: !st.isDone })}
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition",
                    st.isDone
                      ? "border-hop-forest/40 bg-hop-mint/25 text-hop-forest"
                      : "border-hop-ink/15 bg-hop-white text-transparent hover:border-hop-forest/30 hover:text-hop-slate",
                  )}
                >
                  <Check className="h-4 w-4" />
                </button>

                <Avatar size="sm" className="mt-0.5 h-8 w-8 shrink-0">
                  {st.createdBy?.avatarUrl ? (
                    <AvatarImage src={st.createdBy.avatarUrl} alt={st.createdBy.fullName} />
                  ) : null}
                  <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                    {st.createdBy?.fullName ? initials(st.createdBy.fullName) : <UserRound className="h-3.5 w-3.5" />}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium text-hop-ink", st.isDone && "text-hop-slate line-through")}>
                    {st.title}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-hop-slate">
                    {st.createdBy?.fullName ? (
                      <>
                        <span>Added by</span>
                        <span className="font-medium text-hop-forest">{st.createdBy.fullName}</span>
                      </>
                    ) : (
                      <span>Added by unknown</span>
                    )}
                    {formatAddedAt(st.createdAt) ? (
                      <>
                        <span aria-hidden>·</span>
                        <span>{formatAddedAt(st.createdAt)}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <SubtaskTimeInput
                    subtaskId={st.id}
                    minutes={st.timeTakenMinutes}
                    onSave={async (id, minutes) => {
                      await updateSubtask(id, { timeTakenMinutes: minutes });
                    }}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          className="h-8 w-8 text-hop-slate opacity-70 transition group-hover:opacity-100 hover:bg-hop-paper hover:text-hop-ink"
                          aria-label="Subtask actions"
                        />
                      }
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="z-50 w-40 border-hop-ink/10 bg-hop-white">
                      <DropdownMenuItem onClick={() => openEditSubtask(st)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setSubtaskToDelete(st)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))
          )}
        </ul>

        <div className="border-t border-hop-ink/10 bg-hop-paper p-3">
          <div className="flex gap-2">
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addSubtask();
                }
              }}
              placeholder="Add a subtask…"
              className="h-9 flex-1 border-hop-ink/12 bg-hop-white text-sm"
            />
            <Button
              type="button"
              size="sm"
              disabled={adding || !newTitle.trim()}
              onClick={() => void addSubtask()}
              className="h-9 gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={editingSubtask != null} onOpenChange={(open) => !open && setEditingSubtask(null)}>
        <DialogContent className="max-w-sm p-5">
          <DialogHeader>
            <DialogTitle>Edit subtask</DialogTitle>
            <DialogDescription>Update the subtask title and time logged.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void saveSubtaskEdit(e)} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="subtask-edit-title">Title</Label>
              <Input
                id="subtask-edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="subtask-edit-time">Time (minutes)</Label>
              <Input
                id="subtask-edit-time"
                type="number"
                min={0}
                step={5}
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingSubtask(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit || !editTitle.trim()}>
                {savingEdit ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={subtaskToDelete != null}
        onOpenChange={(open) => !open && !deletingSubtask && setSubtaskToDelete(null)}
        title="Delete subtask?"
        description={
          subtaskToDelete
            ? `"${subtaskToDelete.title}" will be removed permanently. This cannot be undone.`
            : ""
        }
        confirming={deletingSubtask}
        onConfirm={confirmDeleteSubtask}
      />
    </>
  );
}
