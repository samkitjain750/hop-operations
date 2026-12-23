import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import type {
  EmployeeOption,
  ProjectMemberRole,
  ProjectStatus,
  ProjectWorkspaceMember,
  ProjectWorkspacePayload,
} from "@/lib/projects/workspace-types";

type SaveState = "idle" | "saving" | "saved";
type Section = "overview" | "tasks" | "files";

type ProjectWorkspaceState = {
  projectId: string | null;
  workspace: ProjectWorkspacePayload | null;
  employees: EmployeeOption[];
  loading: boolean;
  saveState: SaveState;
  activeSection: Section;
  commentDraft: string;
  replyToId: string | null;
  typingUserIds: string[];
  setActiveSection: (section: Section) => void;
  setCommentDraft: (v: string) => void;
  setReplyToId: (id: string | null) => void;
  setTypingUserIds: (ids: string[]) => void;
  setEmployees: (employees: EmployeeOption[]) => void;
  openProject: (projectId: string) => Promise<void>;
  closeProject: () => void;
  refresh: () => Promise<void>;
  patchProject: (patch: {
    name?: string;
    description?: string | null;
    clientName?: string | null;
    clientEmail?: string | null;
    status?: ProjectStatus;
    priority?: string;
    endDate?: string | null;
    tags?: string[];
    estimatedTimeline?: string | null;
    members?: ProjectWorkspaceMember[];
  }) => Promise<void>;
  addMember: (userId: string) => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
  postComment: () => Promise<void>;
  uploadAttachment: (file: File) => Promise<void>;
};

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useProjectWorkspaceStore = create<ProjectWorkspaceState>((set, get) => ({
  projectId: null,
  workspace: null,
  employees: [],
  loading: false,
  saveState: "idle",
  activeSection: "overview",
  commentDraft: "",
  replyToId: null,
  typingUserIds: [],

  setActiveSection: (activeSection) => set({ activeSection }),
  setCommentDraft: (commentDraft) => set({ commentDraft }),
  setReplyToId: (replyToId) => set({ replyToId }),
  setTypingUserIds: (typingUserIds) => set({ typingUserIds }),
  setEmployees: (employees) => set({ employees }),

  async openProject(projectId) {
    set({ projectId, loading: true, workspace: null, activeSection: "overview" });
    await get().refresh();
    set({ loading: false });
  },

  closeProject() {
    set({
      projectId: null,
      workspace: null,
      commentDraft: "",
      replyToId: null,
      typingUserIds: [],
      saveState: "idle",
    });
  },

  async refresh() {
    const { projectId } = get();
    if (!projectId) return;
    const res = await apiFetch(`/api/projects/${projectId}/workspace`, {
      credentials: "include",
      cache: "no-store",
    });
    const body = await res.json();
    if (res.ok && body.success) set({ workspace: body.data as ProjectWorkspacePayload });
  },

  async patchProject(patch) {
    const { projectId } = get();
    if (!projectId) return;
    set({ saveState: "saving" });
    const res = await apiFetch(`/api/projects/${projectId}/workspace`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(patch),
    });
    const body = await res.json();
    if (res.ok && body.success) {
      set({ saveState: "saved" });
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => set({ saveState: "idle" }), 2000);
      await get().refresh();
    } else {
      set({ saveState: "idle" });
    }
  },

  async addMember(userId) {
    const { workspace, employees } = get();
    if (!workspace || workspace.members.some((m) => m.userId === userId)) return;
    const emp = employees.find((e) => e.id === userId);
    const next: ProjectWorkspaceMember[] = [
      ...workspace.members,
      {
        id: `tmp-${userId}`,
        userId,
        role: "CONTRIBUTOR" as ProjectMemberRole,
        sortOrder: workspace.members.length,
        user: { id: userId, fullName: emp?.fullName, avatarUrl: emp?.avatarUrl },
      },
    ];
    await get().patchProject({ members: next });
  },

  async removeMember(userId) {
    const { workspace } = get();
    if (!workspace) return;
    await get().patchProject({ members: workspace.members.filter((m) => m.userId !== userId) });
  },

  async postComment() {
    const { projectId, commentDraft, replyToId } = get();
    if (!projectId || !commentDraft.trim()) return;
    const res = await apiFetch(`/api/projects/${projectId}/comments`, {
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

  async uploadAttachment(file) {
    const { projectId } = get();
    if (!projectId) return;
    const form = new FormData();
    form.set("file", file);
    const res = await apiFetch(`/api/projects/${projectId}/attachments`, {
      method: "POST",
      body: form,
      credentials: "include",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.message ?? "Upload failed");
    }
    await get().refresh();
  },
}));
