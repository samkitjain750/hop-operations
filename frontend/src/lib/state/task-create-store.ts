import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import { combineDueDateTime } from "@/lib/task-due-datetime";
import type { DraftMember } from "@/lib/projects/workspace-types";
import type { TaskPriority } from "@/lib/design-tokens";
import type { TaskStatus } from "@/lib/print-stages";

type EmployeeOption = { id: string; fullName: string; avatarUrl?: string | null };
type ProjectOption = { id: string; name: string };

type TaskDraft = {
  title: string;
  description: string;
  projectName: string;
  assigneeId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
  estimatedHours: string;
  memberSearch: string;
};

type TaskCreateState = {
  open: boolean;
  saving: boolean;
  myUserId: string;
  employees: EmployeeOption[];
  projects: ProjectOption[];
  /** When set, task is locked to this project (create from project workspace). */
  lockedProjectId: string | null;
  title: string;
  description: string;
  projectName: string;
  assigneeId: string;
  members: DraftMember[];
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
  estimatedHours: string;
  memberSearch: string;
  pendingFiles: File[];
  setOpen: (open: boolean) => void;
  /** Open the dialog locked to a project (prefills project, clears the rest of the draft). */
  openForProject: (project: ProjectOption, employees?: EmployeeOption[]) => void;
  /** Patch draft fields (form inputs). */
  setField: (patch: Partial<TaskDraft>) => void;
  setEmployees: (employees: EmployeeOption[]) => void;
  setProjects: (projects: ProjectOption[]) => void;
  setMyUserId: (id: string) => void;
  reset: () => void;
  addMember: (userId: string) => void;
  removeMember: (userId: string) => void;
  addPendingFiles: (files: File[]) => void;
  removePendingFile: (index: number) => void;
  submit: () => Promise<string | null>;
};

const initial = {
  lockedProjectId: null as string | null,
  title: "",
  description: "",
  projectName: "",
  assigneeId: "",
  members: [] as DraftMember[],
  priority: "MEDIUM" as TaskPriority,
  status: "TODO" as TaskStatus,
  dueDate: "",
  dueTime: "",
  estimatedHours: "",
  memberSearch: "",
  pendingFiles: [] as File[],
};

export const useTaskCreateStore = create<TaskCreateState>((set, get) => ({
  open: false,
  saving: false,
  myUserId: "",
  employees: [],
  projects: [],
  ...initial,

  setOpen: (open) => set(open ? { open, lockedProjectId: null } : { open }),
  openForProject: (project, employees) =>
    set((s) => ({
      ...initial,
      open: true,
      saving: false,
      lockedProjectId: project.id,
      projectName: project.name,
      employees: employees ?? s.employees,
      projects: s.projects.some((p) => p.id === project.id) ? s.projects : [...s.projects, project],
    })),
  setField: (patch) => set(patch),
  setEmployees: (employees) => set({ employees }),
  setProjects: (projects) => set({ projects }),
  setMyUserId: (myUserId) => set({ myUserId }),

  reset: () => set({ ...initial }),

  addMember: (userId) => {
    const { employees, members, assigneeId } = get();
    if (userId === assigneeId || members.some((m) => m.userId === userId)) return;
    const emp = employees.find((e) => e.id === userId);
    if (!emp) return;
    set({ members: [...members, { userId, fullName: emp.fullName, role: "CONTRIBUTOR", avatarUrl: emp.avatarUrl }] });
  },

  removeMember: (userId) => set((s) => ({ members: s.members.filter((m) => m.userId !== userId) })),

  addPendingFiles: (files) =>
    set((s) => ({ pendingFiles: [...s.pendingFiles, ...files] })),

  removePendingFile: (index) =>
    set((s) => ({ pendingFiles: s.pendingFiles.filter((_, i) => i !== index) })),

  async submit() {
    const s = get();
    if (!s.title.trim()) return null;
    if (!s.assigneeId) return null;
    set({ saving: true });

    const matchedProject = s.lockedProjectId
      ? s.projects.find((p) => p.id === s.lockedProjectId) ?? s.projects[0]
      : s.projects.find((p) => p.name.toLowerCase() === s.projectName.trim().toLowerCase());
    const collaboratorIds = [
      ...new Set([s.assigneeId, ...s.members.map((m) => m.userId)].filter(Boolean)),
    ];

    const dueDate = combineDueDateTime(s.dueDate, s.dueTime);

    try {
      const res = await apiFetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: s.title.trim(),
          description: s.description.trim() || undefined,
          projectId: s.lockedProjectId ?? matchedProject?.id,
          assigneeId: s.assigneeId,
          collaboratorIds,
          priority: s.priority,
          status: s.status,
          dueDate: dueDate ?? undefined,
          estimatedHours: s.estimatedHours.trim() || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        set({ saving: false });
        return null;
      }
      const taskId = body.data?.id as string | undefined;
      if (!taskId) {
        set({ saving: false });
        return null;
      }

      for (const file of s.pendingFiles) {
        const form = new FormData();
        form.set("file", file);
        await apiFetch(`/api/tasks/${taskId}/attachments`, {
          method: "POST",
          body: form,
          credentials: "include",
        });
      }

      set({ open: false, saving: false });
      get().reset();
      return taskId;
    } catch {
      set({ saving: false });
      return null;
    }
  },
}));
