export type TaskStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type CollaboratorRole = "OWNER" | "CONTRIBUTOR" | "WATCHER";

export type WorkspaceUser = {
  id: string;
  fullName?: string;
  email?: string;
  avatarUrl?: string | null;
};

export type WorkspaceCollaborator = {
  id: string;
  userId: string;
  role: CollaboratorRole;
  sortOrder: number;
  user: WorkspaceUser;
};

export type WorkspaceComment = {
  id: string;
  taskId: string;
  userId: string;
  parentId: string | null;
  body: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  fullName?: string;
  avatarPath?: string | null;
  reactions: Array<{ emoji: string; userId: string; fullName?: string }>;
  replies?: WorkspaceComment[];
};

export type WorkspaceActivity = {
  id: string;
  taskId: string;
  userId: string | null;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  fullName?: string | null;
  avatarPath?: string | null;
};

export type WorkspaceAttachment = {
  id: string;
  taskId: string;
  userId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
  fullName?: string | null;
};

export type JobSpecs = {
  clientPo?: string;
  quantity?: string;
  size?: string;
  gsm?: string;
  finish?: string;
  machine?: string;
};

export type WorkspaceTask = {
  id: string;
  createdById?: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: Priority;
  dueDate?: string | null;
  estimatedHours?: number | null;
  progress?: number;
  tags?: string[];
  jobSpecs?: JobSpecs | null;
  recurringRule?: string | null;
  assignee?: WorkspaceUser | null;
  project?: { id: string; name: string } | null;
  timeTakenMinutes?: number;
  subtasks?: Array<{
    id: string;
    title: string;
    isDone: boolean;
    timeTakenMinutes?: number;
    createdAt?: string;
    createdById?: string | null;
    createdBy?: { id: string; fullName: string; avatarUrl?: string | null } | null;
  }>;
};

export type TaskWorkspaceChatLink = {
  id: string;
  conversationId: string;
  conversationName: string;
  conversationType: string;
  messageId: string;
  sourceMessageId: string | null;
  createdAt: string;
  chatUrl: string;
};

export type TaskParticipantRole =
  | "ADMIN"
  | "CREATOR"
  | "ASSIGNEE"
  | "COLLABORATOR"
  | "WATCHER"
  | "MANAGER"
  | "MEMBER"
  | "GUEST";

export type TaskPermissions = {
  canManageTask: boolean;
  canDeleteTask: boolean;
  canChangeAssignee: boolean;
  canManageCollaborators: boolean;
  canUploadFiles: boolean;
  canLogWork: boolean;
  canComment: boolean;
  participantRole: TaskParticipantRole;
  projectAccessLevel: "FULL" | "TASK_ONLY" | null;
};

export type TaskWorkspacePayload = {
  task: WorkspaceTask;
  collaborators: WorkspaceCollaborator[];
  watchers: WorkspaceCollaborator[];
  contributors: WorkspaceCollaborator[];
  comments: WorkspaceComment[];
  activity: WorkspaceActivity[];
  attachments: WorkspaceAttachment[];
  linkedTasks: TaskWorkspaceChatLink[];
  onlineUserIds: string[];
  permissions?: TaskPermissions;
};

export type EmployeeOption = { id: string; fullName: string; avatarUrl?: string | null };
