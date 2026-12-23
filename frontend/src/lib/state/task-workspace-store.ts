import { create } from "zustand";
import { apiFetch, apiJson } from "@/lib/api";
import type {
  EmployeeOption,
  TaskWorkspacePayload,
  WorkspaceCollaborator,
  WorkspaceTask,
} from "@/lib/tasks/workspace-types";

type SaveState = "idle" | "saving" | "saved";

type TaskWorkspaceState = {
  open: boolean;
  taskId: string | null;
  workspace: TaskWorkspacePayload | null;
  employees: EmployeeOption[];
  myUserId: string;
  myUserRole: "ADMIN" | "EMPLOYEE";
  myAvatarUrl: string | null;
  myFullName: string;
  loading: boolean;
  saveState: SaveState;
  commentDraft: string;
  replyToId: string | null;
  activeSection: "overview" | "checklist" | "files" | "discussion";
  typingUserIds: string[];
  setOpen: (open: boolean) => void;
  setActiveSection: (section: TaskWorkspaceState["activeSection"]) => void;
  setCommentDraft: (value: string) => void;
  setReplyToId: (id: string | null) => void;
  setTypingUserIds: (ids: string[]) => void;
  setEmployees: (employees: EmployeeOption[]) => void;
  setMyUserId: (id: string) => void;
  setMyUserRole: (role: "ADMIN" | "EMPLOYEE") => void;
  setMyAvatarUrl: (url: string | null) => void;
  setMyFullName: (name: string) => void;
  openTask: (taskId: string) => Promise<void>;
  closeTask: () => void;
  refresh: () => Promise<void>;
  patchWorkspace: (patch: Partial<WorkspaceTask> & { collaborators?: WorkspaceCollaborator[] }) => Promise<void>;
  addCollaborator: (userId: string) => Promise<void>;
  reorderCollaborators: (orderedUserIds: string[]) => Promise<void>;
  postComment: () => Promise<void>;
  toggleReaction: (commentId: string, emoji: string) => Promise<void>;
  uploadAttachment: (file: File) => Promise<void>;
  applyRemoteUpdate: (workspace: Partial<TaskWorkspacePayload>) => void;
};

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useTaskWorkspaceStore = create<TaskWorkspaceState>((set, get) => ({
  open: false,
  taskId: null,
  workspace: null,
  employees: [],
  myUserId: "",
  myUserRole: "EMPLOYEE",
  myAvatarUrl: null,
  myFullName: "",
  loading: false,
  saveState: "idle",
  commentDraft: "",
  replyToId: null,
  activeSection: "overview",
  typingUserIds: [],

  setOpen: (open) => set({ open }),
  setActiveSection: (activeSection) => set({ activeSection }),
  setCommentDraft: (commentDraft) => set({ commentDraft }),
  setReplyToId: (replyToId) => set({ replyToId }),
  setTypingUserIds: (typingUserIds) => set({ typingUserIds }),
  setEmployees: (employees) => set({ employees }),
  setMyUserId: (myUserId) => set({ myUserId }),
  setMyUserRole: (myUserRole) => set({ myUserRole }),
  setMyAvatarUrl: (myAvatarUrl) => set({ myAvatarUrl }),
  setMyFullName: (myFullName) => set({ myFullName }),

  async openTask(taskId) {
    const prev = get();
    const sameTask = prev.taskId === taskId && prev.open;
    set({
      open: true,
      taskId,
      loading: !sameTask,
      workspace: sameTask ? prev.workspace : null,
      activeSection: sameTask ? prev.activeSection : "overview",
    });
    await get().refresh();
    set({ loading: false });
  },

  closeTask() {
    set({
      open: false,
      taskId: null,
      workspace: null,
      commentDraft: "",
      replyToId: null,
      typingUserIds: [],
      saveState: "idle",
    });
  },

  async refresh() {
    const { taskId } = get();
    if (!taskId) return;
    const { body, ok } = await apiJson<TaskWorkspacePayload>(`/api/tasks/${taskId}/workspace`, {
      credentials: "include",
      cache: "no-store",
    });
    if (ok && body.data) set({ workspace: body.data });
  },

  async patchWorkspace(patch) {
    const { taskId, workspace } = get();
    if (!taskId || !workspace) return;
    set({ saveState: "saving" });
    const collaborators = (
      patch.collaborators ??
      workspace.collaborators
    ).map((c) => ({
      userId: c.userId,
      role: c.role,
      sortOrder: c.sortOrder,
    }));
    const { body, ok } = await apiJson<{
      task: WorkspaceTask;
      collaborators?: WorkspaceCollaborator[];
    }>(`/api/tasks/${taskId}/workspace`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        title: patch.title ?? workspace.task.title,
        description: patch.description ?? workspace.task.description,
        status: patch.status ?? workspace.task.status,
        priority: patch.priority ?? workspace.task.priority,
        dueDate: patch.dueDate ?? workspace.task.dueDate,
        estimatedHours: patch.estimatedHours ?? workspace.task.estimatedHours,
        progress: patch.progress ?? workspace.task.progress ?? 0,
        tags: patch.tags ?? workspace.task.tags ?? [],
        recurringRule: patch.recurringRule ?? workspace.task.recurringRule,
        projectId: workspace.task.project?.id ?? null,
        assigneeId: patch.assignee?.id ?? workspace.task.assignee?.id ?? null,
        collaborators,
      }),
    });
    if (ok && body.data) {
      set((s) => ({
        workspace: s.workspace
          ? {
              ...s.workspace,
              task: { ...s.workspace.task, ...body.data!.task },
              collaborators: body.data!.collaborators ?? s.workspace.collaborators,
            }
          : s.workspace,
        saveState: "saved",
      }));
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => set({ saveState: "idle" }), 2000);
      void get().refresh();
    } else {
      set({ saveState: "idle" });
    }
  },

  async addCollaborator(userId) {
    const { workspace } = get();
    if (!workspace || workspace.collaborators.some((c) => c.userId === userId)) return;
    const employee = get().employees.find((e) => e.id === userId);
    const next: WorkspaceCollaborator[] = [
      ...workspace.collaborators,
      {
        id: `tmp-${userId}`,
        userId,
        role: "CONTRIBUTOR",
        sortOrder: workspace.collaborators.length,
        user: { id: userId, fullName: employee?.fullName, avatarUrl: employee?.avatarUrl },
      },
    ];
    await get().patchWorkspace({ collaborators: next });
  },

  async reorderCollaborators(orderedUserIds) {
    const { workspace } = get();
    if (!workspace) return;
    const next = orderedUserIds
      .map((userId, i) => {
        const c = workspace.collaborators.find((x) => x.userId === userId);
        return c ? { ...c, sortOrder: i } : null;
      })
      .filter(Boolean) as WorkspaceCollaborator[];
    await get().patchWorkspace({ collaborators: next });
  },

  async postComment() {
    const { taskId, commentDraft, replyToId } = get();
    if (!taskId || !commentDraft.trim()) return;
    const res = await apiFetch(`/api/tasks/${taskId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ body: commentDraft.trim(), parentId: replyToId }),
    });
    if (res.ok) {
      set({ commentDraft: "", replyToId: null });
      await get().refresh();
    }
  },

  async toggleReaction(commentId, emoji) {
    const { taskId } = get();
    if (!taskId) return;
    await apiFetch(`/api/tasks/${taskId}/comments/${commentId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ emoji }),
    });
    await get().refresh();
  },

  async uploadAttachment(file) {
    const { taskId } = get();
    if (!taskId) return;
    const form = new FormData();
    form.set("file", file);
    await apiFetch(`/api/tasks/${taskId}/attachments`, {
      method: "POST",
      body: form,
      credentials: "include",
    });
    await get().refresh();
  },

  applyRemoteUpdate(partial) {
    set((s) => ({
      workspace: s.workspace ? { ...s.workspace, ...partial } : s.workspace,
    }));
  },
}));
