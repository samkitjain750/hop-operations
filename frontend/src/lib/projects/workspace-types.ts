export type ProjectStatus = "PLANNING" | "ACTIVE" | "REVIEW" | "COMPLETED" | "ARCHIVED";
export type ProjectPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type ProjectMemberRole = "OWNER" | "ADMIN" | "CONTRIBUTOR" | "VIEWER";
export type ProjectVisibility = "PRIVATE" | "TEAM" | "PUBLIC";

export type EmployeeOption = {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
};

export type DraftMember = {
  userId: string;
  fullName: string;
  role: ProjectMemberRole;
  avatarUrl?: string | null;
};

export type LinkedTaskOption = {
  id: string;
  title: string;
  status?: string;
  projectId?: string | null;
};

export type ProjectWorkspaceMember = {
  id: string;
  userId: string;
  role: ProjectMemberRole;
  sortOrder: number;
  user: { id: string; fullName?: string; avatarUrl?: string | null };
};

export type ProjectWorkspaceComment = {
  id: string;
  projectId: string;
  userId: string;
  parentId: string | null;
  body: string;
  isPinned: boolean;
  createdAt: string;
  fullName?: string;
  avatarPath?: string | null;
  replies?: ProjectWorkspaceComment[];
};

export type ProjectWorkspaceActivity = {
  id: string;
  projectId: string;
  userId: string | null;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  fullName?: string | null;
};

export type ProjectWorkspaceAttachment = {
  id: string;
  projectId: string;
  userId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  webViewLink?: string | null;
  downloadLink?: string | null;
  thumbnailLink?: string | null;
  googleFileId?: string;
  isDrive?: boolean;
  fullName?: string | null;
  createdAt: string;
};

export type ProjectDriveMeta = {
  folderId: string | null;
  folderUrl: string | null;
  meta: Record<string, string> | null;
  syncStatus: string | null;
};

export type ProjectWorkspaceSubtask = {
  id: string;
  title: string;
  isDone: boolean;
  timeTakenMinutes: number;
};

export type ProjectWorkspaceTask = {
  id: string;
  title: string;
  status: string;
  priority?: string;
  projectId?: string | null;
  dueDate?: string | null;
  timeTakenMinutes?: number;
  subtasks?: ProjectWorkspaceSubtask[];
};

export type ProjectWorkspaceData = {
  id: string;
  name: string;
  description?: string | null;
  clientName?: string | null;
  clientEmail?: string | null;
  endDate?: string | null;
  status: string;
  uiStatus?: ProjectStatus;
  priority?: ProjectPriority;
  progress?: number;
  tags?: string[];
  color?: string;
  visibility?: ProjectVisibility;
  estimatedTimeline?: string | null;
};

export type ProjectWorkspacePayload = {
  project: ProjectWorkspaceData;
  drive?: ProjectDriveMeta | null;
  members: ProjectWorkspaceMember[];
  comments: ProjectWorkspaceComment[];
  activity: ProjectWorkspaceActivity[];
  attachments: ProjectWorkspaceAttachment[];
  linkedTasks: ProjectWorkspaceTask[];
  onlineUserIds: string[];
  chatChannelId?: string | null;
  accessLevel?: "FULL" | "TASK_ONLY";
  permissions?: {
    accessLevel: "FULL" | "TASK_ONLY";
    projectRole: "OWNER" | "MANAGER" | "MEMBER" | "GUEST" | null;
    canManageProject: boolean;
    canManageMembers: boolean;
  };
};

/** Single source for project status label + badge tone (card, filter tabs, workspace). */
export const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string; tone: string }> = [
  { value: "PLANNING", label: "Planning", tone: "border-hop-ink/12 bg-hop-paper text-hop-slate" },
  { value: "ACTIVE", label: "Active", tone: "border-hop-forest/25 bg-hop-mint/25 text-hop-forest" },
  { value: "REVIEW", label: "Review", tone: "border-hop-press/30 bg-hop-press/10 text-[#9a4a12]" },
  { value: "COMPLETED", label: "Completed", tone: "border-hop-ink/12 bg-hop-paper text-hop-ink" },
  { value: "ARCHIVED", label: "Archived", tone: "border-hop-ink/12 bg-hop-paper text-hop-slate" },
];

export function projectStatusOption(status: string) {
  return STATUS_OPTIONS.find((s) => s.value === status);
}
