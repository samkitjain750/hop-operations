import { useMemo } from "react";
import { Loader2, Paperclip, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Field, MoreOptions } from "@/components/workspace/field";
import { hop, PRIORITY_LABEL, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, PRINT_STAGE_ORDER, type TaskStatus } from "@/lib/print-stages";
import { initials } from "@/lib/ui-helpers";
import { useTaskCreateStore } from "@/lib/state/task-create-store";

const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];
const SELECT = `${hop.select} w-full`;

export function TaskCreateModal({
  onCreated,
  onOpenWorkspace,
}: {
  onCreated?: () => void;
  onOpenWorkspace?: (taskId: string) => void;
}) {
  const store = useTaskCreateStore();

  const filteredEmployees = useMemo(() => {
    const q = store.memberSearch.trim().toLowerCase();
    const taken = new Set([store.assigneeId, ...store.members.map((m) => m.userId)]);
    return store.employees.filter(
      (e) => e.id !== store.myUserId && !taken.has(e.id) && (!q || e.fullName.toLowerCase().includes(q)),
    );
  }, [store.employees, store.members, store.assigneeId, store.memberSearch, store.myUserId]);

  const canSubmit = !store.saving && store.title.trim() !== "" && store.assigneeId !== "";

  function close() {
    store.setOpen(false);
    store.reset();
  }

  async function handleCreate() {
    if (!canSubmit) return;
    const id = await store.submit();
    if (id) {
      onCreated?.();
      onOpenWorkspace?.(id);
    } else {
      toast.error("Could not create the task. Check the title and assignee, then try again.");
    }
  }

  return (
    <Dialog open={store.open} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto p-5 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-semibold text-hop-ink">New task</DialogTitle>
          <DialogDescription className="text-hop-slate">
            Add a title and an assignee. Everything else is optional.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
        >
          <Field label="Title" htmlFor="task-create-title" required>
            <Input
              id="task-create-title"
              autoFocus
              value={store.title}
              onChange={(e) => store.setField({ title: e.target.value })}
              placeholder="e.g. Approve fabric samples"
              className={hop.input}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assignee" htmlFor="task-create-assignee" required>
              <select
                id="task-create-assignee"
                value={store.assigneeId}
                onChange={(e) => store.setField({ assigneeId: e.target.value })}
                className={SELECT}
              >
                <option value="">Select assignee…</option>
                {store.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id === store.myUserId ? `${e.fullName} (you)` : e.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project" htmlFor="task-create-project">
              {store.lockedProjectId ? (
                <Input id="task-create-project" value={store.projectName} readOnly className={`${hop.input} cursor-default bg-hop-paper`} />
              ) : (
                <select
                  id="task-create-project"
                  value={store.projectName}
                  onChange={(e) => store.setField({ projectName: e.target.value })}
                  className={SELECT}
                >
                  <option value="">No project</option>
                  {store.projects.map((p) => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Priority" htmlFor="task-create-priority">
              <select
                id="task-create-priority"
                value={store.priority}
                onChange={(e) => store.setField({ priority: e.target.value as TaskPriority })}
                className={SELECT}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                ))}
              </select>
            </Field>
            <Field label="Due date" htmlFor="task-create-due">
              <Input
                id="task-create-due"
                type="date"
                value={store.dueDate}
                onChange={(e) => store.setField({ dueDate: e.target.value })}
                className={hop.input}
              />
            </Field>
          </div>

          <MoreOptions>
            <Field label="Description" htmlFor="task-create-description">
              <Textarea
                id="task-create-description"
                value={store.description}
                onChange={(e) => store.setField({ description: e.target.value })}
                placeholder="Context, acceptance criteria, links…"
                className="min-h-24 border-hop-ink/12 bg-hop-white text-sm"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Status" htmlFor="task-create-status">
                <select
                  id="task-create-status"
                  value={store.status}
                  onChange={(e) => store.setField({ status: e.target.value as TaskStatus })}
                  className={SELECT}
                >
                  {PRINT_STAGE_ORDER.map((s) => (
                    <option key={s} value={s}>{PRINT_STAGE_LABEL[s]}</option>
                  ))}
                </select>
              </Field>
              <Field label="Due time" htmlFor="task-create-time" hint="Defaults to 5:00 PM.">
                <Input
                  id="task-create-time"
                  type="time"
                  value={store.dueTime}
                  onChange={(e) => store.setField({ dueTime: e.target.value })}
                  className={hop.input}
                />
              </Field>
              <Field label="Estimated hours" htmlFor="task-create-hours">
                <Input
                  id="task-create-hours"
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={store.estimatedHours}
                  onChange={(e) => store.setField({ estimatedHours: e.target.value })}
                  className={hop.input}
                />
              </Field>
            </div>

            <div className="space-y-2">
              <p className={hop.text.label}>Collaborators</p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
                <Input
                  value={store.memberSearch}
                  onChange={(e) => store.setField({ memberSearch: e.target.value })}
                  placeholder="Search teammates…"
                  aria-label="Search teammates"
                  className={`${hop.input} pl-9`}
                />
              </div>
              {filteredEmployees.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {filteredEmployees.slice(0, 8).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => store.addMember(e.id)}
                      className="flex items-center gap-2 rounded-full border border-hop-ink/10 bg-hop-white py-1 pl-1 pr-3 text-xs text-hop-ink hover:border-hop-forest/30"
                    >
                      <Avatar className="h-6 w-6">
                        {e.avatarUrl ? <AvatarImage src={e.avatarUrl} alt="" /> : null}
                        <AvatarFallback className="bg-hop-forest text-xs text-white">{initials(e.fullName)}</AvatarFallback>
                      </Avatar>
                      {e.fullName}
                      <Plus className="h-3 w-3 text-hop-forest" aria-hidden />
                    </button>
                  ))}
                </div>
              ) : null}
              {store.members.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {store.members.map((m) => (
                    <li
                      key={m.userId}
                      className="inline-flex items-center gap-1.5 rounded-full border border-hop-forest/25 bg-hop-mint/25 py-1 pl-3 pr-1.5 text-xs text-hop-forest"
                    >
                      {m.fullName}
                      <button
                        type="button"
                        className="rounded-full p-0.5 hover:bg-hop-forest/10"
                        onClick={() => store.removeMember(m.userId)}
                        aria-label={`Remove ${m.fullName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className={hop.text.label}>Attachments</p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-hop-ink/20 bg-hop-paper px-4 py-5 text-sm text-hop-slate transition-colors focus-within:ring-2 focus-within:ring-hop-forest/40 hover:border-hop-forest/40">
                <Paperclip className="h-4 w-4" aria-hidden />
                Choose files to attach (max 12 MB each)
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    if (files.length) store.addPendingFiles(files);
                    e.target.value = "";
                  }}
                />
              </label>
              {store.pendingFiles.length ? (
                <ul className="space-y-1.5">
                  {store.pendingFiles.map((f, i) => (
                    <li
                      key={`${f.name}-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-hop-ink/10 bg-hop-white px-3 py-1.5"
                    >
                      <span className="min-w-0 truncate text-sm text-hop-ink">{f.name}</span>
                      <span className="shrink-0 text-xs text-hop-slate">{(f.size / 1024).toFixed(0)} KB</span>
                      <button
                        type="button"
                        className="shrink-0 text-hop-slate hover:text-rose-600"
                        onClick={() => store.removePendingFile(i)}
                        aria-label={`Remove ${f.name}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </MoreOptions>

          <div className="flex justify-end gap-2 border-t border-hop-ink/10 pt-4">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {store.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {store.saving ? "Creating…" : "Create task"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
