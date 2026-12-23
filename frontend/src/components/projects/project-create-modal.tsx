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
import { cn } from "@/lib/utils";
import { hop, PRIORITY_LABEL, type TaskPriority } from "@/lib/design-tokens";
import { initials } from "@/lib/ui-helpers";
import { PRINT_STAGE_LABEL } from "@/lib/print-stages";
import { useProjectCreateStore } from "@/lib/state/project-create-store";
import {
  STATUS_OPTIONS,
  type ProjectMemberRole,
  type ProjectStatus,
} from "@/lib/projects/workspace-types";

const ROLE_OPTIONS: Array<{ value: ProjectMemberRole; label: string }> = [
  { value: "ADMIN", label: "Admin" },
  { value: "CONTRIBUTOR", label: "Contributor" },
  { value: "VIEWER", label: "Viewer" },
];

const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];
const SELECT = `${hop.select} w-full`;

export function ProjectCreateModal({ onCreated }: { onCreated?: (projectId?: string) => void }) {
  const store = useProjectCreateStore();

  const filteredEmployees = useMemo(() => {
    const q = store.memberSearch.trim().toLowerCase();
    const taken = new Set(store.members.map((m) => m.userId));
    return store.employees.filter(
      (e) => e.id !== store.myUserId && !taken.has(e.id) && (!q || e.fullName.toLowerCase().includes(q)),
    );
  }, [store.employees, store.members, store.memberSearch, store.myUserId]);

  const unlinkedTasks = useMemo(
    () => store.availableTasks.filter((t) => !t.projectId || store.linkedTaskIds.includes(t.id)),
    [store.availableTasks, store.linkedTaskIds],
  );

  const canSubmit = !store.saving && store.name.trim() !== "";

  function close() {
    store.setOpen(false);
    store.reset();
  }

  async function handleCreate() {
    if (!canSubmit) return;
    const id = await store.submit();
    if (id) onCreated?.(id);
    else toast.error("Could not create the project. Check the name and try again.");
  }

  return (
    <Dialog open={store.open} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto p-5 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-semibold text-hop-ink">New project</DialogTitle>
          <DialogDescription className="text-hop-slate">
            Give it a name. Client, team and the rest are optional.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
        >
          <Field label="Project name" htmlFor="project-create-name" required>
            <Input
              id="project-create-name"
              autoFocus
              value={store.name}
              onChange={(e) => store.setField({ name: e.target.value })}
              placeholder="e.g. Spring collection"
              className={hop.input}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Client" htmlFor="project-create-client">
              <Input
                id="project-create-client"
                value={store.clientName}
                onChange={(e) => store.setField({ clientName: e.target.value })}
                className={hop.input}
              />
            </Field>
            <Field label="Deadline" htmlFor="project-create-deadline">
              <Input
                id="project-create-deadline"
                type="date"
                value={store.endDate}
                onChange={(e) => store.setField({ endDate: e.target.value })}
                className={hop.input}
              />
            </Field>
            <Field label="Priority" htmlFor="project-create-priority">
              <select
                id="project-create-priority"
                value={store.priority}
                onChange={(e) => store.setField({ priority: e.target.value as TaskPriority })}
                className={SELECT}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                ))}
              </select>
            </Field>
          </div>

          <MoreOptions>
            <Field label="Description" htmlFor="project-create-description">
              <Textarea
                id="project-create-description"
                value={store.description}
                onChange={(e) => store.setField({ description: e.target.value })}
                placeholder="Goals, scope, deliverables…"
                className="min-h-24 border-hop-ink/12 bg-hop-white text-sm"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Client email" htmlFor="project-create-email">
                <Input
                  id="project-create-email"
                  type="email"
                  value={store.clientEmail}
                  onChange={(e) => store.setField({ clientEmail: e.target.value })}
                  className={hop.input}
                />
              </Field>
              <Field label="Status" htmlFor="project-create-status">
                <select
                  id="project-create-status"
                  value={store.status}
                  onChange={(e) => store.setField({ status: e.target.value as ProjectStatus })}
                  className={SELECT}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Tags" htmlFor="project-create-tags" hint="Comma separated.">
                <Input
                  id="project-create-tags"
                  value={store.tags}
                  onChange={(e) => store.setField({ tags: e.target.value })}
                  placeholder="client, q2"
                  className={hop.input}
                />
              </Field>
            </div>

            <div className="space-y-2">
              <p className={hop.text.label}>Team</p>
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
                <ul className="space-y-1.5">
                  {store.members.map((m) => (
                    <li
                      key={m.userId}
                      className="flex items-center gap-2 rounded-lg border border-hop-ink/10 bg-hop-white px-3 py-1.5"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm text-hop-ink">{m.fullName}</span>
                      <select
                        value={m.role}
                        onChange={(e) => store.setMemberRole(m.userId, e.target.value as ProjectMemberRole)}
                        aria-label={`Role for ${m.fullName}`}
                        className="h-8 rounded-md border border-hop-ink/12 bg-hop-white px-2 text-xs text-hop-ink"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="shrink-0 text-hop-slate hover:text-rose-600"
                        onClick={() => store.removeMember(m.userId)}
                        aria-label={`Remove ${m.fullName}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {unlinkedTasks.length > 0 ? (
              <div className="space-y-2">
                <p className={hop.text.label}>Link existing tasks</p>
                <ul className="max-h-40 space-y-1.5 overflow-y-auto">
                  {unlinkedTasks.map((t) => {
                    const checked = store.linkedTaskIds.includes(t.id);
                    return (
                      <li key={t.id}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors",
                            checked ? "border-hop-forest/40 bg-hop-mint/20" : "border-hop-ink/10 bg-hop-white",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => store.toggleLinkedTask(t.id)}
                            className="accent-hop-forest"
                          />
                          <span className="min-w-0 flex-1 truncate text-hop-ink">{t.title}</span>
                          <span className="shrink-0 text-xs text-hop-slate">
                            {PRINT_STAGE_LABEL[t.status as keyof typeof PRINT_STAGE_LABEL] ?? t.status}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className={hop.text.label}>Attachments</p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-hop-ink/20 bg-hop-paper px-4 py-5 text-sm text-hop-slate transition-colors focus-within:ring-2 focus-within:ring-hop-forest/40 hover:border-hop-forest/40">
                <Paperclip className="h-4 w-4" aria-hidden />
                Choose files (uploaded after the project is created)
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    if (files.length) useProjectCreateStore.setState({ pendingFiles: [...store.pendingFiles, ...files] });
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
                      <button
                        type="button"
                        className="shrink-0 text-hop-slate hover:text-rose-600"
                        onClick={() =>
                          useProjectCreateStore.setState({
                            pendingFiles: store.pendingFiles.filter((_, idx) => idx !== i),
                          })
                        }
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
              {store.saving ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
