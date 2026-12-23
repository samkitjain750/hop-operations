import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  CheckSquare,
  ChevronRight,
  FileText,
  FolderKanban,
  Loader2,
  MessagesSquare,
  Paperclip,
  Plus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { PRIORITY_LABEL, hop, priorityBadgeClass, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, PRINT_STAGE_STYLE, type TaskStatus } from "@/lib/print-stages";
import { initials } from "@/lib/ui-helpers";
import { useProjectWorkspaceStore } from "@/lib/state/project-workspace-store";
import { bindProjectWorkspaceSocket } from "@/lib/projects/project-workspace-socket";
import { STATUS_OPTIONS, projectStatusOption, type ProjectStatus } from "@/lib/projects/workspace-types";
import { useTaskCreateStore } from "@/lib/state/task-create-store";
import { ProjectFilesPanel } from "@/components/projects/project-files-panel";
import { Field } from "@/components/workspace/field";
import { ActivityToggleButton, WorkspaceActivity, useActivityPanel } from "@/components/workspace/workspace-activity";
import { WorkspaceFrame, WorkspaceRail } from "@/components/workspace/workspace-rail";

const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];
const SELECT = `${hop.select} w-full disabled:opacity-60`;

const RAIL_ITEMS = [
  { key: "overview", label: "Overview", icon: FileText },
  { key: "tasks", label: "Tasks", icon: CheckSquare },
  { key: "files", label: "Files", icon: Paperclip },
] as const;

function taskStatusLabel(status: string) {
  return PRINT_STAGE_LABEL[status as TaskStatus] ?? status.replace(/_/g, " ");
}

export function ProjectWorkspaceSurface({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const store = useProjectWorkspaceStore();
  const activityPanel = useActivityPanel();
  const nameRef = useRef<HTMLTextAreaElement | null>(null);
  const project = store.workspace?.project;
  const [localName, setLocalName] = useState("");
  const [localDescription, setLocalDescription] = useState("");
  const [addMemberId, setAddMemberId] = useState("");

  useEffect(() => {
    if (!store.projectId) return;
    return bindProjectWorkspaceSocket(store.projectId);
  }, [store.projectId]);

  useEffect(() => {
    if (!project) return;
    setLocalName(project.name);
    setLocalDescription(project.description ?? "");
  }, [project?.id, project?.name, project?.description, project?.tags]);

  useEffect(() => {
    const el = nameRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [localName, store.loading]);

  const debouncedSave = useCallback(
    (patch: Parameters<typeof store.patchProject>[0]) => {
      void store.patchProject(patch);
    },
    [store],
  );

  const availableEmployees = useMemo(
    () => store.employees.filter((e) => !store.workspace?.members.some((m) => m.userId === e.id)),
    [store.employees, store.workspace?.members],
  );

  const projectTasks = useMemo(() => {
    const pid = store.projectId;
    return (store.workspace?.linkedTasks ?? []).filter(
      (t) => !pid || !t.projectId || t.projectId === pid,
    );
  }, [store.projectId, store.workspace?.linkedTasks]);

  const accessLevel = store.workspace?.accessLevel ?? "FULL";
  const isTaskOnly = accessLevel === "TASK_ONLY";
  const canManageProject = store.workspace?.permissions?.canManageProject ?? true;
  const canManageMembers = store.workspace?.permissions?.canManageMembers ?? true;
  const members = store.workspace?.members ?? [];
  const activity = store.workspace?.activity ?? [];
  const statusOption = project?.uiStatus ? projectStatusOption(project.uiStatus) : undefined;

  useEffect(() => {
    if (isTaskOnly && store.activeSection !== "tasks") {
      store.setActiveSection("tasks");
    }
  }, [isTaskOnly, store.activeSection, store]);

  const onlineProfiles = (store.workspace?.onlineUserIds ?? []).map((id) => {
    const u = store.employees.find((e) => e.id === id) ?? members.find((m) => m.userId === id)?.user;
    return { id, fullName: u?.fullName, avatarUrl: u?.avatarUrl ?? null };
  });

  const railItems = RAIL_ITEMS.filter((item) => !(isTaskOnly && item.key !== "tasks"));

  const chatChannelId = store.workspace?.chatChannelId;

  return (
    <WorkspaceFrame>
      <WorkspaceRail
        icon={FolderKanban}
        kind="Project"
        subtitle={project?.clientName}
        items={[...railItems]}
        active={store.activeSection}
        onSelect={store.setActiveSection}
        online={onlineProfiles}
        navPrefix={
          chatChannelId ? (
            <button
              type="button"
              onClick={() => navigate("/chat", { state: { openConversationId: chatChannelId } })}
              className="flex shrink-0 items-center gap-2 rounded-lg border border-hop-forest/25 bg-hop-mint/20 px-3 py-2 text-sm font-medium text-hop-forest transition-colors hover:bg-hop-mint/35 lg:mb-2 lg:w-full lg:gap-2.5 lg:py-2.5"
            >
              <MessagesSquare className="h-4 w-4" aria-hidden />
              Project chat
            </button>
          ) : null
        }
      />

      <main className="relative z-10 flex w-full min-w-0 shrink-0 flex-col bg-hop-white lg:h-full lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-hidden">
        <header className="flex shrink-0 flex-col gap-3 border-b border-hop-ink/10 bg-hop-white px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div className="min-w-0 flex-1">
            <Button variant="ghost" size="sm" className="-ml-2 mb-1.5 text-hop-slate hover:text-hop-ink" onClick={onClose}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Projects
            </Button>
            {store.loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-hop-forest" aria-label="Loading" />
            ) : (
              <textarea
                ref={nameRef}
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                onBlur={() => canManageProject && debouncedSave({ name: localName })}
                readOnly={!canManageProject}
                rows={1}
                aria-label="Project name"
                className="w-full resize-none overflow-hidden bg-transparent font-display text-xl font-semibold leading-snug text-hop-ink outline-none placeholder:text-hop-slate read-only:cursor-default"
                placeholder="Project name"
              />
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {project?.priority ? (
                <span className={cn(priorityBadgeClass(project.priority), store.activeSection === "overview" && "max-lg:hidden")}>
                  {PRIORITY_LABEL[project.priority] ?? project.priority}
                </span>
              ) : null}
              {statusOption ? <span className={cn("hop-stamp", statusOption.tone, store.activeSection === "overview" && "max-lg:hidden")}>{statusOption.label}</span> : null}
              <span className="text-xs text-hop-slate" aria-live="polite">
                {store.saveState === "saving" ? "Saving…" : store.saveState === "saved" ? "Saved" : ""}
              </span>
            </div>
          </div>
          <ActivityToggleButton open={activityPanel.open} onToggle={activityPanel.toggle} count={activity.length} />
        </header>

        <div className="hop-scrollbar-hidden px-4 py-4 sm:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden">
          {isTaskOnly ? (
            <div className="mb-4 rounded-xl border border-hop-press/30 bg-hop-press/10 px-4 py-3 text-sm text-[#9a4a12]">
              Task-only access — you can view your assigned tasks for this project, not the full workspace.
            </div>
          ) : null}
          <AnimatePresence mode="wait">
            {store.activeSection === "overview" && project ? (
              <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Field label="Status" htmlFor="project-status">
                    <select
                      id="project-status"
                      value={project.uiStatus ?? "PLANNING"}
                      onChange={(e) => debouncedSave({ status: e.target.value as ProjectStatus })}
                      disabled={!canManageProject}
                      className={SELECT}
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Priority" htmlFor="project-priority">
                    <select
                      id="project-priority"
                      value={project.priority ?? "MEDIUM"}
                      onChange={(e) => debouncedSave({ priority: e.target.value })}
                      disabled={!canManageProject}
                      className={SELECT}
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Deadline" htmlFor="project-deadline">
                    <Input
                      id="project-deadline"
                      type="date"
                      value={project.endDate ? new Date(project.endDate).toISOString().slice(0, 10) : ""}
                      disabled={!canManageProject}
                      onChange={(e) =>
                        debouncedSave({ endDate: e.target.value ? new Date(e.target.value).toISOString() : null })
                      }
                    />
                  </Field>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Field label="Client name" htmlFor="project-client-name">
                    <Input
                      id="project-client-name"
                      defaultValue={project.clientName ?? ""}
                      disabled={!canManageProject}
                      onBlur={(e) => debouncedSave({ clientName: e.target.value || null })}
                    />
                  </Field>
                  <Field label="Client email" htmlFor="project-client-email">
                    <Input
                      id="project-client-email"
                      defaultValue={project.clientEmail ?? ""}
                      disabled={!canManageProject}
                      onBlur={(e) => debouncedSave({ clientEmail: e.target.value || null })}
                    />
                  </Field>
                </div>
                <Field label="Description" htmlFor="project-description">
                  <Textarea
                    id="project-description"
                    value={localDescription}
                    disabled={!canManageProject}
                    onChange={(e) => setLocalDescription(e.target.value)}
                    onBlur={() => debouncedSave({ description: localDescription })}
                    className="min-h-28"
                    placeholder="Goals, scope, milestones…"
                  />
                </Field>
                <div className="rounded-xl border border-hop-ink/10 bg-hop-paper p-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-hop-forest" aria-hidden />
                    <h3 className="text-sm font-medium text-hop-ink">Team</h3>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {members.map((m) => (
                      <li
                        key={m.userId}
                        className="inline-flex items-center gap-1.5 rounded-full border border-hop-ink/10 bg-hop-white py-1 pl-1 pr-2 text-xs text-hop-ink"
                      >
                        <Avatar className="h-6 w-6">
                          {m.user.avatarUrl ? <AvatarImage src={m.user.avatarUrl} alt="" /> : null}
                          <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(m.user.fullName)}</AvatarFallback>
                        </Avatar>
                        {m.user.fullName}
                        {canManageMembers ? (
                          <button
                            type="button"
                            className="ml-0.5 rounded-full p-0.5 text-hop-slate hover:bg-rose-500/10 hover:text-rose-600"
                            onClick={() => void store.removeMember(m.userId)}
                            aria-label={`Remove ${m.user.fullName}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {canManageMembers ? (
                    <div className="mt-3 flex gap-2">
                      <select
                        value={addMemberId}
                        onChange={(e) => setAddMemberId(e.target.value)}
                        aria-label="Add teammate"
                        className={cn(SELECT, "min-w-0 flex-1")}
                      >
                        <option value="">Add teammate…</option>
                        {availableEmployees.map((e) => (
                          <option key={e.id} value={e.id}>{e.fullName}</option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        className="h-9"
                        disabled={!addMemberId}
                        onClick={() => {
                          void store.addMember(addMemberId).then(() => setAddMemberId(""));
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  ) : null}
                </div>
              </motion.div>
            ) : null}

            {store.activeSection === "tasks" ? (
              <motion.div key="tasks" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className={hop.text.sectionTitle}>Project tasks</h3>
                    <p className="mt-1 text-xs text-hop-slate">
                      {projectTasks.length} task{projectTasks.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!project || !store.projectId) return;
                      useTaskCreateStore.getState().openForProject(
                        { id: store.projectId, name: project.name },
                        store.employees.map((e) => ({ id: e.id, fullName: e.fullName, avatarUrl: e.avatarUrl })),
                      );
                    }}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    New task
                  </Button>
                </div>
                <ul className="space-y-2">
                  {projectTasks.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/tasks/${t.id}`)}
                        className="flex w-full items-center gap-3 rounded-xl border border-hop-ink/10 bg-hop-white px-4 py-3 text-left transition-colors hover:border-hop-forest/25"
                      >
                        <p className="min-w-0 flex-1 truncate text-sm font-medium text-hop-ink">{t.title}</p>
                        {(t.subtasks?.length ?? 0) > 0 ? (
                          <span className="shrink-0 text-xs text-hop-slate">
                            {t.subtasks!.filter((st) => st.isDone).length}/{t.subtasks!.length}
                          </span>
                        ) : null}
                        <span className={cn("hop-stamp shrink-0", PRINT_STAGE_STYLE[t.status as TaskStatus])}>
                          {taskStatusLabel(t.status)}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-hop-slate" aria-hidden />
                      </button>
                    </li>
                  ))}
                  {projectTasks.length === 0 ? (
                    <li className="rounded-xl border border-dashed border-hop-ink/15 py-8 text-center text-sm text-hop-slate">
                      No tasks for this project yet.
                    </li>
                  ) : null}
                </ul>
              </motion.div>
            ) : null}

            {store.activeSection === "files" && store.projectId ? (
              <motion.div key="files" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <ProjectFilesPanel projectId={store.projectId} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </main>

      <WorkspaceActivity
        activity={activity}
        showOnMobile={store.activeSection === railItems[0]?.key}
        desktopOpen={activityPanel.open}
      />
    </WorkspaceFrame>
  );
}
