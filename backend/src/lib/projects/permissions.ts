import { query } from "@/lib/db/connection.js";
import { projectMembers, type ProjectMemberRole } from "@/lib/db/projectMembers.js";
import {
  canViewProject,
  getProjectAccessInfo,
  type ProjectAccessInfo,
} from "@/lib/projects/access.js";

/** Full project member access vs task-scoped guest access. */
export type ProjectAccessLevel = "FULL" | "TASK_ONLY" | "NONE";

/** User-facing project roles (maps from stored ProjectMemberRole). */
export type ProjectRole = "OWNER" | "MANAGER" | "MEMBER" | "GUEST";

export function mapProjectMemberRole(role: ProjectMemberRole): ProjectRole {
  if (role === "OWNER") return "OWNER";
  if (role === "ADMIN") return "MANAGER";
  return "MEMBER";
}

export function projectRoleLabel(role: ProjectRole): string {
  if (role === "OWNER") return "Owner";
  if (role === "MANAGER") return "Manager";
  if (role === "MEMBER") return "Member";
  return "Guest";
}

export async function getProjectMemberRole(
  projectId: string,
  userId: string,
): Promise<ProjectMemberRole | null> {
  const members = await projectMembers.findByProjectId(projectId);
  return members.find((m) => m.userId === userId)?.role ?? null;
}

export async function getMappedProjectRole(
  projectId: string,
  userId: string,
  project?: ProjectAccessInfo | null,
): Promise<ProjectRole | null> {
  const memberRole = await getProjectMemberRole(projectId, userId);
  if (memberRole) return mapProjectMemberRole(memberRole);
  const info = project ?? (await getProjectAccessInfo(projectId));
  if (info?.createdById === userId) return "OWNER";
  return null;
}

export async function hasTaskOnlyProjectAccess(userId: string, projectId: string): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `SELECT t.id FROM \`Task\` t
     WHERE t.projectId = ?
       AND (
         t.assigneeId = ?
         OR t.createdById = ?
         OR EXISTS (
           SELECT 1 FROM \`TaskCollaborator\` tc
           WHERE tc.taskId = t.id AND tc.userId = ?
         )
       )
     LIMIT 1`,
    [projectId, userId, userId, userId],
  );
  return rows.length > 0;
}

export async function getProjectAccessLevel(
  auth: { session: { sub: string; role: string } },
  projectId: string,
): Promise<ProjectAccessLevel> {
  if (auth.session.role === "ADMIN") return "FULL";
  const project = await getProjectAccessInfo(projectId);
  if (!project) return "NONE";
  if (await canViewProject(auth, project)) return "FULL";
  if (await hasTaskOnlyProjectAccess(auth.session.sub, projectId)) return "TASK_ONLY";
  return "NONE";
}

export function canManageProject(role: ProjectRole | null, isPlatformAdmin: boolean): boolean {
  if (isPlatformAdmin) return true;
  return role === "OWNER" || role === "MANAGER";
}

export function canDeleteProject(role: ProjectRole | null, isPlatformAdmin: boolean): boolean {
  if (isPlatformAdmin) return true;
  return role === "OWNER";
}

export function canManageProjectMembers(role: ProjectRole | null, isPlatformAdmin: boolean): boolean {
  return canManageProject(role, isPlatformAdmin);
}

export function canCreateProjectTasks(role: ProjectRole | null, isPlatformAdmin: boolean): boolean {
  if (isPlatformAdmin) return true;
  return role === "OWNER" || role === "MANAGER" || role === "MEMBER";
}
