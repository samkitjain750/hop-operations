import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import type {
  DraftMember,
  EmployeeOption,
  LinkedTaskOption,
  ProjectPriority,
  ProjectStatus,
  ProjectVisibility,
} from "@/lib/projects/workspace-types";

type ProjectDraft = {
  name: string;
  clientName: string;
  clientEmail: string;
  description: string;
  endDate: string;
  priority: ProjectPriority;
  status: ProjectStatus;
  tags: string;
  memberSearch: string;
};

type ProjectCreateState = {
  open: boolean;
  saving: boolean;
  myUserId: string;
  employees: EmployeeOption[];
  availableTasks: LinkedTaskOption[];
  name: string;
  clientName: string;
  clientEmail: string;
  description: string;
  endDate: string;
  priority: ProjectPriority;
  status: ProjectStatus;
  tags: string;
  color: string;
  icon: string;
  visibility: ProjectVisibility;
  estimatedTimeline: string;
  members: DraftMember[];
  linkedTaskIds: string[];
  commentDraft: string;
  pendingFiles: File[];
  memberSearch: string;
  setOpen: (open: boolean) => void;
  setField: (patch: Partial<ProjectDraft>) => void;
  setEmployees: (employees: EmployeeOption[]) => void;
  setAvailableTasks: (tasks: LinkedTaskOption[]) => void;
  setMyUserId: (id: string) => void;
  reset: () => void;
  addMember: (userId: string, role?: DraftMember["role"]) => void;
  removeMember: (userId: string) => void;
  setMemberRole: (userId: string, role: DraftMember["role"]) => void;
  toggleLinkedTask: (taskId: string) => void;
  submit: () => Promise<string | null>;
};

const initialDraft = {
  name: "",
  clientName: "",
  clientEmail: "",
  description: "",
  endDate: "",
  priority: "MEDIUM" as ProjectPriority,
  status: "PLANNING" as ProjectStatus,
  tags: "",
  color: "violet",
  icon: "◆",
  visibility: "TEAM" as ProjectVisibility,
  estimatedTimeline: "",
  members: [] as DraftMember[],
  linkedTaskIds: [] as string[],
  commentDraft: "",
  pendingFiles: [] as File[],
  memberSearch: "",
};

export const useProjectCreateStore = create<ProjectCreateState>((set, get) => ({
  open: false,
  saving: false,
  myUserId: "",
  employees: [],
  availableTasks: [],
  ...initialDraft,

  setOpen: (open) => set({ open }),
  setField: (patch) => set(patch),
  setEmployees: (employees) => set({ employees }),
  setAvailableTasks: (availableTasks) => set({ availableTasks }),
  setMyUserId: (myUserId) => set({ myUserId }),

  reset: () => set({ ...initialDraft }),

  addMember: (userId, role = "CONTRIBUTOR") => {
    const { employees, members, myUserId } = get();
    if (userId === myUserId || members.some((m) => m.userId === userId)) return;
    const emp = employees.find((e) => e.id === userId);
    if (!emp) return;
    set({ members: [...members, { userId, fullName: emp.fullName, role, avatarUrl: emp.avatarUrl }] });
  },

  removeMember: (userId) => set((s) => ({ members: s.members.filter((m) => m.userId !== userId) })),

  setMemberRole: (userId, role) =>
    set((s) => ({
      members: s.members.map((m) => (m.userId === userId ? { ...m, role } : m)),
    })),

  toggleLinkedTask: (taskId) =>
    set((s) => ({
      linkedTaskIds: s.linkedTaskIds.includes(taskId)
        ? s.linkedTaskIds.filter((id) => id !== taskId)
        : [...s.linkedTaskIds, taskId],
    })),

  async submit() {
    const state = get();
    if (!state.name.trim()) return null;
    set({ saving: true });
    try {
      const res = await apiFetch("/api/projects/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: state.name.trim(),
          clientName: state.clientName.trim() || null,
          clientEmail: state.clientEmail.trim() || null,
          description: state.description.trim() || null,
          endDate: state.endDate || null,
          priority: state.priority,
          status: state.status,
          tags: state.tags.split(",").map((t) => t.trim()).filter(Boolean),
          color: state.color,
          icon: state.icon,
          visibility: state.visibility,
          estimatedTimeline: state.estimatedTimeline.trim() || null,
          members: state.members.map((m, i) => ({ userId: m.userId, role: m.role, sortOrder: i + 1 })),
          linkedTaskIds: state.linkedTaskIds,
          initialComment: state.commentDraft.trim() || null,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) return null;
      const projectId = body.data?.project?.id as string;

      if (state.commentDraft.trim() && projectId) {
        await apiFetch(`/api/projects/${projectId}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ body: state.commentDraft.trim() }),
        });
      }

      for (const file of state.pendingFiles) {
        const form = new FormData();
        form.set("file", file);
        await apiFetch(`/api/projects/${projectId}/attachments`, {
          method: "POST",
          body: form,
          credentials: "include",
        });
      }

      set({ open: false, saving: false });
      get().reset();
      return projectId;
    } catch {
      set({ saving: false });
      return null;
    }
  },
}));
