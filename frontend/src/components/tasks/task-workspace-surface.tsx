import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  AtSign,
  CheckSquare,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Pin,
  SquareKanban,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MentionTextarea } from "@/components/ui/mention-textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { PRIORITY_LABEL, hop, priorityBadgeClass, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, PRINT_STAGE_ORDER } from "@/lib/print-stages";
import { initials } from "@/lib/ui-helpers";
import {
  dueDateInputValue,
  dueTimeInputValue,
  combineDueDateTime,
} from "@/lib/task-due-datetime";
import { useTaskWorkspaceStore } from "@/lib/state/task-workspace-store";
import { bindTaskWorkspaceSocket, emitTaskTyping } from "@/lib/tasks/task-workspace-socket";
import type { WorkspaceComment, WorkspaceCollaborator } from "@/lib/tasks/workspace-types";
import { TaskSubtasksPanel } from "@/components/tasks/task-subtasks-panel";
import { formatDateTime } from "@/lib/datetime";
import { DriveExplorer } from "@/components/drive/drive-explorer";
import { Field } from "@/components/workspace/field";
import { ActivityToggleButton, WorkspaceActivity, useActivityPanel } from "@/components/workspace/workspace-activity";
import { WorkspaceFrame, WorkspaceRail } from "@/components/workspace/workspace-rail";

const SELECT = `${hop.select} w-full disabled:opacity-60`;
const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];

function CollaboratorStack({
  collaborators,
  onRemove,
  editable = true,
}: {
  collaborators: WorkspaceCollaborator[];
  onRemove: (userId: string) => void;
  editable?: boolean;
}) {
  if (collaborators.length === 0) {
    return <p className="text-xs text-hop-slate">No collaborators yet</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2">
      {collaborators.map((c) => (
        <li
          key={c.userId}
          className="inline-flex items-center gap-1.5 rounded-full border border-hop-ink/10 bg-hop-white py-1 pl-1 pr-2.5 text-xs text-hop-ink"
        >
          <Avatar className="h-6 w-6">
            {c.user.avatarUrl ? <AvatarImage src={c.user.avatarUrl} alt={c.user.fullName} /> : null}
            <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(c.user.fullName)}</AvatarFallback>
          </Avatar>
          {c.user.fullName}
          {editable ? (
            <button
              type="button"
              className="ml-0.5 rounded-full p-0.5 text-hop-slate hover:bg-rose-500/10 hover:text-rose-600"
              onClick={() => onRemove(c.userId)}
              aria-label={`Remove ${c.user.fullName}`}
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function CommentItem({
  comment,
  onReply,
  onReact,
}: {
  comment: WorkspaceComment;
  onReply: (id: string) => void;
  onReact: (id: string, emoji: string) => void;
}) {
  return (
    <div className={cn("rounded-xl border border-hop-ink/10 bg-hop-paper p-3", comment.isPinned && "ring-1 ring-hop-forest/30")}>
      <div className="flex gap-2">
        <Avatar size="sm" className="h-8 w-8 shrink-0">
          {comment.avatarPath ? <AvatarImage src={`/api/profile/avatar/${comment.avatarPath}`} alt="" /> : null}
          <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(comment.fullName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-hop-ink">{comment.fullName ?? "User"}</span>
            <span className="text-xs text-hop-slate">{formatDateTime(comment.createdAt)}</span>
            {comment.isPinned ? <Pin className="h-3 w-3 text-hop-forest" aria-label="Pinned" /> : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-hop-ink">{comment.body}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {["👍", "🔥", "✅", "👀"].map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                className="rounded-md border border-hop-ink/10 bg-hop-white px-1.5 py-0.5 text-xs hover:bg-hop-mint/20"
                onClick={() => onReact(comment.id, emoji)}
              >
                {emoji}{" "}
                {comment.reactions.filter((r) => r.emoji === emoji).length || ""}
              </button>
            ))}
            <button type="button" className="text-xs font-medium text-hop-forest hover:underline" onClick={() => onReply(comment.id)}>
              Reply
            </button>
          </div>
          {comment.replies?.length ? (
            <div className="mt-3 space-y-2 border-l border-hop-ink/10 pl-3">
              {comment.replies.map((reply) => (
                <CommentItem key={reply.id} comment={reply} onReply={onReply} onReact={onReact} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const RAIL_ITEMS = [
  { key: "overview", label: "Overview", icon: FileText },
  { key: "checklist", label: "Subtasks", icon: CheckSquare },
  { key: "files", label: "Files", icon: Paperclip },
  { key: "discussion", label: "Discussion", icon: MessageSquare },
] as const;

export type TaskWorkspaceSurfaceProps = {
  projects: Array<{ id: string; name: string }>;
  onTaskUpdated?: () => void;
  onClose: () => void;
};

export function TaskWorkspaceSurface({ projects, onTaskUpdated, onClose }: TaskWorkspaceSurfaceProps) {
  const store = useTaskWorkspaceStore();
  const activityPanel = useActivityPanel();
  const typingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [localTitle, setLocalTitle] = useState("");
  const [localDescription, setLocalDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [addMemberId, setAddMemberId] = useState("");

  const task = store.workspace?.task;
  const permissions = store.workspace?.permissions;
  const teamUserIds = useMemo(() => {
    const ids = new Set<string>();
    if (task?.assignee?.id) ids.add(task.assignee.id);
    for (const c of store.workspace?.collaborators ?? []) ids.add(c.userId);
    return [...ids];
  }, [task?.assignee?.id, store.workspace?.collaborators]);
  const canEditOverview = permissions?.canManageTask ?? false;
  const canManageCollaborators = permissions?.canManageCollaborators ?? false;
  const canChangeAssignee = permissions?.canChangeAssignee ?? false;
  const canUploadFiles = permissions?.canUploadFiles ?? true;
  const canComment = permissions?.canComment ?? true;
  const participantRole = permissions?.participantRole;

  useEffect(() => {
    if (!store.taskId) return;
    const unbind = bindTaskWorkspaceSocket(store.taskId);
    return unbind;
  }, [store.taskId]);

  useEffect(() => {
    if (!task) return;
    setLocalTitle(task.title);
    setLocalDescription(task.description ?? "");
    setDueDate(dueDateInputValue(task.dueDate));
    setDueTime(dueTimeInputValue(task.dueDate));
  }, [task?.id, task?.title, task?.description, task?.tags, task?.dueDate]);

  const debouncedSave = useCallback(
    (patch: Parameters<typeof store.patchWorkspace>[0]) => {
      void store.patchWorkspace(patch).then(() => onTaskUpdated?.());
    },
    [store, onTaskUpdated],
  );

  const availableEmployees = useMemo(
    () => store.employees.filter((e) => !store.workspace?.collaborators.some((c) => c.userId === e.id)),
    [store.employees, store.workspace?.collaborators],
  );

  const assigneeEmployee = useMemo(() => {
    const assigneeId = task?.assignee?.id;
    if (!assigneeId) return null;
    return store.employees.find((e) => e.id === assigneeId) ?? null;
  }, [task?.assignee?.id, store.employees]);

  const onlineProfiles = useMemo(() => {
    const ids = store.workspace?.onlineUserIds ?? [];
    return ids.map((id) => {
      const collab = store.workspace?.collaborators.find((c) => c.userId === id);
      if (collab) {
        return { id, fullName: collab.user.fullName, avatarUrl: collab.user.avatarUrl ?? null };
      }
      const emp = store.employees.find((e) => e.id === id);
      if (emp) return { id, fullName: emp.fullName, avatarUrl: emp.avatarUrl ?? null };
      if (task?.assignee?.id === id) {
        return {
          id,
          fullName: task.assignee.fullName,
          avatarUrl: task.assignee.avatarUrl ?? null,
        };
      }
      if (id === store.myUserId) {
        return { id, fullName: store.myFullName || "You", avatarUrl: store.myAvatarUrl ?? null };
      }
      return { id, fullName: "User", avatarUrl: null as string | null };
    });
  }, [
    store.workspace?.onlineUserIds,
    store.workspace?.collaborators,
    store.employees,
    store.myUserId,
    store.myAvatarUrl,
    store.myFullName,
    task?.assignee,
  ]);

  const handleCommentTyping = () => {
    if (!store.taskId) return;
    emitTaskTyping(store.taskId, true);
    if (typingRef.current) clearTimeout(typingRef.current);
    typingRef.current = setTimeout(() => emitTaskTyping(store.taskId!, false), 1200);
  };

  const removeCollaborator = (userId: string) => {
    if (!canManageCollaborators) return;
    const next = (store.workspace?.collaborators ?? []).filter((c) => c.userId !== userId);
    void store.patchWorkspace({ collaborators: next }).then(() => onTaskUpdated?.());
  };

  const linkedTasks = store.workspace?.linkedTasks ?? [];

  return (
    <WorkspaceFrame>
      <WorkspaceRail
        icon={SquareKanban}
        kind="Task"
        subtitle={task?.project?.name}
        items={[...RAIL_ITEMS]}
        active={store.activeSection}
        onSelect={store.setActiveSection}
        online={onlineProfiles}
      />

      {/* Center — header fixed, body scrolls */}
      <main className="relative z-10 flex min-h-[26rem] min-w-0 shrink-0 flex-col overflow-hidden bg-hop-white lg:h-full lg:min-h-0 lg:flex-1 lg:shrink">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-hop-ink/10 bg-hop-white px-5 py-3">
          <div className="min-w-0 flex-1">
            <Button variant="ghost" size="sm" className="-ml-2 mb-1.5 text-hop-slate" onClick={onClose}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Tasks
            </Button>
            {store.loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-hop-forest" aria-label="Loading" />
            ) : (
              <input
                value={localTitle}
                onChange={(e) => setLocalTitle(e.target.value)}
                onBlur={() => debouncedSave({ title: localTitle })}
                readOnly={!canEditOverview}
                aria-label="Task title"
                className="w-full bg-transparent font-display text-xl font-semibold text-hop-ink outline-none placeholder:text-hop-slate"
                placeholder="Task title"
              />
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {task ? <span className={cn(priorityBadgeClass(task.priority), store.activeSection === "overview" && "max-lg:hidden")}>{PRIORITY_LABEL[task.priority]}</span> : null}
              {participantRole ? (
                <Badge variant="outline" className={cn("border-hop-ink/15 text-xs capitalize text-hop-slate", store.activeSection === "overview" && "max-lg:hidden")}>
                  {participantRole.toLowerCase().replace("_", " ")}
                </Badge>
              ) : null}
              {task?.project?.name ? (
                <Badge variant="outline" className={cn("border-hop-forest/20 text-xs text-hop-forest", store.activeSection === "overview" && "max-lg:hidden")}>
                  {task.project.name}
                </Badge>
              ) : null}
              <span className="text-xs text-hop-slate" aria-live="polite">
                {store.saveState === "saving" ? "Saving…" : store.saveState === "saved" ? "Saved" : ""}
              </span>
            </div>
          </div>
          <ActivityToggleButton
            open={activityPanel.open}
            onToggle={activityPanel.toggle}
            count={store.workspace?.activity?.length ?? 0}
          />
        </header>

        <div className="hop-scrollbar-hidden min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">
          <AnimatePresence mode="wait">
            {store.activeSection === "overview" && task ? (
              <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                <div className="grid gap-3 lg:grid-cols-2">
                  <Field label="Status" htmlFor="task-status">
                    <select
                      id="task-status"
                      value={task.status}
                      onChange={(e) => debouncedSave({ status: e.target.value as typeof task.status })}
                      disabled={!canEditOverview}
                      className={SELECT}
                    >
                      {PRINT_STAGE_ORDER.map((s) => (
                        <option key={s} value={s}>{PRINT_STAGE_LABEL[s]}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Priority" htmlFor="task-priority">
                    <select
                      id="task-priority"
                      value={task.priority}
                      onChange={(e) => debouncedSave({ priority: e.target.value as typeof task.priority })}
                      disabled={!canEditOverview}
                      className={SELECT}
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Due date" htmlFor="task-due-date">
                    <Input
                      id="task-due-date"
                      type="date"
                      value={dueDate}
                      disabled={!canEditOverview}
                      onChange={(e) => {
                        setDueDate(e.target.value);
                        debouncedSave({ dueDate: combineDueDateTime(e.target.value, dueTime) ?? null });
                      }}
                    />
                  </Field>
                  <Field label="Due time" htmlFor="task-due-time">
                    <Input
                      id="task-due-time"
                      type="time"
                      value={dueTime}
                      disabled={!canEditOverview}
                      onChange={(e) => {
                        setDueTime(e.target.value);
                        debouncedSave({ dueDate: combineDueDateTime(dueDate, e.target.value) ?? null });
                      }}
                    />
                  </Field>
                  <Field label="Project" htmlFor="task-project" className="lg:col-span-2">
                    <select
                      id="task-project"
                      className={SELECT}
                      value={task.project?.id ?? ""}
                      disabled={!canEditOverview}
                      onChange={(e) => {
                        if (!canEditOverview) return;
                        const p = projects.find((x) => x.id === e.target.value);
                        void store.patchWorkspace({}).then(() => {
                          void apiFetch(`/api/tasks/${store.taskId}/workspace`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            credentials: "include",
                            body: JSON.stringify({ projectId: p?.id ?? null }),
                          }).then(() => store.refresh());
                        });
                      }}
                    >
                      <option value="">No project</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Field label="Description" htmlFor="task-description">
                  <Textarea
                    id="task-description"
                    value={localDescription}
                    onChange={(e) => setLocalDescription(e.target.value)}
                    onBlur={() => debouncedSave({ description: localDescription })}
                    disabled={!canEditOverview}
                    className="min-h-20 resize-y border-hop-ink/12 bg-hop-white"
                    placeholder="Add context, links, acceptance criteria…"
                  />
                </Field>

                <div className="rounded-xl border border-hop-ink/10 bg-hop-paper p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-hop-forest" aria-hidden />
                      <h3 className="text-sm font-medium text-hop-ink">People</h3>
                    </div>
                    <span className="text-xs text-hop-slate">
                      {(store.workspace?.collaborators.length ?? 0) + (task.assignee ? 1 : 0)} member
                      {(store.workspace?.collaborators.length ?? 0) + (task.assignee ? 1 : 0) === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="mt-4 space-y-4">
                    <Field label="Assignee" htmlFor="task-assignee">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          {task.assignee ? (
                            <>
                              {assigneeEmployee?.avatarUrl ? (
                                <AvatarImage src={assigneeEmployee.avatarUrl} alt={task.assignee.fullName} />
                              ) : null}
                              <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                                {initials(task.assignee.fullName)}
                              </AvatarFallback>
                            </>
                          ) : (
                            <AvatarFallback className="bg-hop-slate/20 text-xs text-hop-slate">?</AvatarFallback>
                          )}
                        </Avatar>
                        <select
                          id="task-assignee"
                          className={cn(SELECT, "min-w-0 flex-1")}
                          value={task.assignee?.id ?? ""}
                          disabled={!canChangeAssignee}
                          onChange={(e) => {
                            if (!canChangeAssignee) return;
                            const u = store.employees.find((x) => x.id === e.target.value);
                            debouncedSave({ assignee: u ? { id: u.id, fullName: u.fullName } : null });
                          }}
                        >
                          <option value="">Unassigned</option>
                          {store.employees.map((e) => (
                            <option key={e.id} value={e.id}>{e.fullName}</option>
                          ))}
                        </select>
                      </div>
                    </Field>

                    <div className="space-y-2">
                      <p className={hop.text.label}>Collaborators</p>
                      <CollaboratorStack
                        collaborators={store.workspace?.collaborators ?? []}
                        editable={canManageCollaborators}
                        onRemove={removeCollaborator}
                      />
                      {(store.workspace?.watchers?.length ?? 0) > 0 ? (
                        <div className="space-y-2 pt-1">
                          <p className={hop.text.label}>Watchers</p>
                          <div className="flex flex-wrap gap-2">
                            {(store.workspace?.watchers ?? []).map((w) => (
                              <span
                                key={w.userId}
                                className="inline-flex items-center gap-1.5 rounded-full border border-hop-ink/10 bg-hop-white py-1 pl-1 pr-2.5 text-xs text-hop-ink"
                                title="Receives task notifications"
                              >
                                <Avatar className="h-6 w-6">
                                  {w.user.avatarUrl ? <AvatarImage src={w.user.avatarUrl} alt="" /> : null}
                                  <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(w.user.fullName)}</AvatarFallback>
                                </Avatar>
                                {w.user.fullName}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {canManageCollaborators ? (
                        <div className="flex gap-2 pt-1">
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
                            type="button"
                            size="sm"
                            className="h-9 shrink-0"
                            disabled={!addMemberId}
                            onClick={() => {
                              void store.addCollaborator(addMemberId).then(() => {
                                setAddMemberId("");
                                onTaskUpdated?.();
                              });
                            }}
                          >
                            Add
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
                {!canEditOverview ? (
                  <p className="text-xs text-hop-slate">
                    As a collaborator you can add subtasks, upload files, and join discussion. Task settings are managed by the assignee.
                  </p>
                ) : null}
              </motion.div>
            ) : null}

            {store.activeSection === "checklist" && store.taskId && task ? (
              <motion.div key="checklist" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <TaskSubtasksPanel
                  task={{
                    id: store.taskId,
                    timeTakenMinutes: Number((task as { timeTakenMinutes?: number }).timeTakenMinutes ?? 0),
                    subtasks: (task.subtasks ?? []).map((s) => ({
                      id: s.id,
                      taskId: store.taskId!,
                      title: s.title,
                      isDone: s.isDone,
                      timeTakenMinutes: s.timeTakenMinutes ?? 0,
                      createdAt:
                        typeof s.createdAt === "string"
                          ? s.createdAt
                          : s.createdAt != null
                            ? new Date(s.createdAt as string | Date).toISOString()
                            : undefined,
                      createdById: s.createdById,
                      createdBy: s.createdBy,
                    })),
                  }}
                  onTaskUpdated={(updated) => {
                    const ws = useTaskWorkspaceStore.getState().workspace;
                    if (updated?.subtasks && ws) {
                      useTaskWorkspaceStore.setState({
                        workspace: {
                          ...ws,
                          task: {
                            ...ws.task,
                            subtasks: updated.subtasks.map((st) => ({
                              id: st.id,
                              title: st.title,
                              isDone: st.isDone,
                              timeTakenMinutes: st.timeTakenMinutes,
                              createdAt: st.createdAt,
                              createdById: st.createdById,
                              createdBy: st.createdBy,
                            })),
                            ...(updated.timeTakenMinutes !== undefined
                              ? { timeTakenMinutes: updated.timeTakenMinutes }
                              : {}),
                          },
                        },
                      });
                    }
                    void store.refresh();
                    onTaskUpdated?.();
                  }}
                />
              </motion.div>
            ) : null}

            {store.activeSection === "files" ? (
              <motion.div key="files" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                {store.taskId ? (
                  <DriveExplorer
                    taskId={store.taskId}
                    canUpload={canUploadFiles}
                    legacyFiles={(store.workspace?.attachments ?? []).map((a) => ({
                      ...a,
                      originalName: a.originalName,
                      createdAt: a.createdAt,
                    }))}
                    onUploadLegacy={async (files) => {
                      for (const file of files) await store.uploadAttachment(file);
                    }}
                    onRefresh={() => void store.refresh()}
                  />
                ) : null}
              </motion.div>
            ) : null}

            {store.activeSection === "discussion" ? (
              <motion.div key="discussion" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                <div className="space-y-3">
                  {(store.workspace?.comments ?? []).map((c) => (
                    <CommentItem
                      key={c.id}
                      comment={c}
                      onReply={(id) => store.setReplyToId(id)}
                      onReact={(id, emoji) => void store.toggleReaction(id, emoji)}
                    />
                  ))}
                </div>
                {store.replyToId ? (
                  <p className="text-xs text-hop-forest">
                    Replying to thread ·{" "}
                    <button type="button" className="font-medium underline" onClick={() => store.setReplyToId(null)}>
                      Cancel
                    </button>
                  </p>
                ) : null}
                {store.typingUserIds.length ? (
                  <p className="text-xs text-hop-slate" aria-live="polite">Someone is typing…</p>
                ) : null}
                <div className="relative rounded-xl border border-hop-ink/12 bg-hop-white p-2">
                  <AtSign className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-hop-slate" aria-hidden />
                  <MentionTextarea
                    allowedUserIds={teamUserIds}
                    value={store.commentDraft}
                    onValueChange={(v) => {
                      store.setCommentDraft(v);
                      handleCommentTyping();
                    }}
                    disabled={!canComment}
                    placeholder={canComment ? "Write a comment… @mention teammates" : "You cannot comment on this task"}
                    className="min-h-20 border-0 bg-transparent pl-8 focus-visible:ring-0"
                  />
                  <div className="flex justify-end pt-1">
                    <Button size="sm" onClick={() => void store.postComment()}>
                      Post
                    </Button>
                  </div>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </main>

      <WorkspaceActivity
        activity={store.workspace?.activity ?? []}
        showOnMobile={store.activeSection === "overview"}
        desktopOpen={activityPanel.open}
      >
        {linkedTasks.length > 0 ? (
          <div className="shrink-0 border-b border-hop-ink/10 px-4 py-3">
            <h3 className="flex items-center gap-2 text-sm font-medium text-hop-ink">
              <MessageSquare className="h-4 w-4 shrink-0 text-hop-forest" aria-hidden />
              Linked in chat
            </h3>
            <ul className="mt-2 space-y-2">
              {linkedTasks.map((link) => (
                <li key={link.id}>
                  <a
                    href={link.chatUrl}
                    className="flex flex-col rounded-lg border border-hop-ink/10 bg-hop-white px-2.5 py-2 text-left transition-colors hover:border-hop-forest/25"
                  >
                    <span className="truncate text-xs font-medium text-hop-ink">{link.conversationName}</span>
                    <span className="text-xs text-hop-slate">
                      {link.conversationType === "DM" ? "Direct message" : link.conversationType === "CHANNEL" ? "Channel" : "Chat"}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </WorkspaceActivity>
    </WorkspaceFrame>
  );
}
