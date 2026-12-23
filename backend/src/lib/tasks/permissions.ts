import { taskCollaborators, type CollaboratorRole } from "@/lib/db/taskCollaborators.js";
import {
  getMappedProjectRole,
  type ProjectAccessLevel,
  type ProjectRole,
} from "@/lib/projects/permissions.js";
import type { TaskAccess } from "@/lib/projects/access.js";

export type TaskParticipantRole =
  | "ADMIN"
  | "CREATOR"
  | "ASSIGNEE"
  | "COLLABORATOR"
  | "WATCHER"
  | "MANAGER"
  | "MEMBER"
  | "GUEST";

export type TaskPermissionContext = {
  isAdmin: boolean;
  userId: string;
  isCreator: boolean;
  isAssignee: boolean;
  collaboratorRole: CollaboratorRole | null;
  projectRole: ProjectRole | null;
  projectAccessLevel: ProjectAccessLevel | null;
  participantRole: TaskParticipantRole;
};

export type TaskPermissions = {
  canManageTask: boolean;
  canDeleteTask: boolean;
  canChangeAssignee: boolean;
  canManageCollaborators: boolean;
  canUploadFiles: boolean;
  canLogWork: boolean;
  canComment: boolean;
  participantRole: TaskParticipantRole;
  projectAccessLevel: ProjectAccessLevel | null;
};

export async function getTaskPermissionContext(
  auth: { session: { sub: string; role: string } },
  task: TaskAccess,
  taskId: string,
  projectAccessLevel: ProjectAccessLevel | null = null,
): Promise<TaskPermissionContext> {
  const userId = auth.session.sub;
  const isAdmin = auth.session.role === "ADMIN";
  const isCreator = task.createdById === userId;
  const isAssignee = task.assigneeId === userId;
  const collaborators = await taskCollaborators.findByTaskId(taskId);
  const collaboratorRole = collaborators.find((c) => c.userId === userId)?.role ?? null;

  let projectRole: ProjectRole | null = null;
  if (task.projectId) {
    projectRole = await getMappedProjectRole(task.projectId, userId);
  }

  let participantRole: TaskParticipantRole = "GUEST";
  if (isAdmin) participantRole = "ADMIN";
  else if (isCreator) participantRole = "CREATOR";
  else if (isAssignee) participantRole = "ASSIGNEE";
  else if (collaboratorRole === "WATCHER") participantRole = "WATCHER";
  else if (collaboratorRole === "OWNER" || collaboratorRole === "CONTRIBUTOR") participantRole = "COLLABORATOR";
  else if (projectRole === "MANAGER") participantRole = "MANAGER";
  else if (projectRole === "MEMBER" || projectRole === "OWNER") participantRole = "MEMBER";
  else if (projectAccessLevel === "TASK_ONLY") participantRole = "GUEST";

  return {
    isAdmin,
    userId,
    isCreator,
    isAssignee,
    collaboratorRole,
    projectRole,
    projectAccessLevel,
    participantRole,
  };
}

export function resolveTaskPermissions(ctx: TaskPermissionContext): TaskPermissions {
  const canManageTask =
    ctx.isAdmin ||
    ctx.isCreator ||
    ctx.isAssignee ||
    ctx.collaboratorRole === "OWNER" ||
    ctx.projectRole === "OWNER" ||
    ctx.projectRole === "MANAGER";

  const canDeleteTask =
    ctx.isAdmin || ctx.isCreator || ctx.isAssignee || ctx.projectRole === "OWNER";

  const canChangeAssignee = canManageTask;
  const canManageCollaborators = canManageTask;

  const canUploadFiles =
    ctx.isAdmin ||
    ctx.isCreator ||
    ctx.isAssignee ||
    ctx.collaboratorRole === "OWNER" ||
    ctx.collaboratorRole === "CONTRIBUTOR" ||
    ctx.projectRole === "OWNER" ||
    ctx.projectRole === "MANAGER" ||
    ctx.projectRole === "MEMBER";

  const canLogWork =
    ctx.isAdmin || ctx.isCreator || ctx.isAssignee || ctx.collaboratorRole === "OWNER";

  const canComment =
    ctx.isAdmin ||
    ctx.isCreator ||
    ctx.isAssignee ||
    ctx.collaboratorRole != null ||
    ctx.projectRole != null;

  return {
    canManageTask,
    canDeleteTask,
    canChangeAssignee,
    canManageCollaborators,
    canUploadFiles,
    canLogWork,
    canComment,
    participantRole: ctx.participantRole,
    projectAccessLevel: ctx.projectAccessLevel,
  };
}

export async function getTaskPermissions(
  auth: { session: { sub: string; role: string } },
  task: TaskAccess,
  taskId: string,
  projectAccessLevel: ProjectAccessLevel | null = null,
): Promise<TaskPermissions> {
  const ctx = await getTaskPermissionContext(auth, task, taskId, projectAccessLevel);
  return resolveTaskPermissions(ctx);
}
