import { queryOne } from "@/lib/db/connection.js";
import { projectMembers } from "@/lib/db/projectMembers.js";
import { taskCollaborators } from "@/lib/db/taskCollaborators.js";

export type ProjectVisibility = "PRIVATE" | "TEAM" | "PUBLIC";

export type ProjectAccessInfo = {
  id: string;
  createdById: string;
  visibility: ProjectVisibility;
};

export type TaskAccess = {
  assigneeId?: string | null;
  createdById: string;
  projectId?: string | null;
};

function normalizeVisibility(value: unknown): ProjectVisibility {
  const v = String(value ?? "TEAM").toUpperCase();
  if (v === "PRIVATE" || v === "PUBLIC") return v;
  return "TEAM";
}

export async function getProjectAccessInfo(projectId: string): Promise<ProjectAccessInfo | null> {
  const row = await queryOne<{ id: string; createdById: string; visibility?: string }>(
    "SELECT id, createdById, visibility FROM `Project` WHERE id = ? LIMIT 1",
    [projectId],
  );
  if (!row) return null;
  return {
    id: String(row.id),
    createdById: String(row.createdById),
    visibility: normalizeVisibility(row.visibility),
  };
}

export async function isProjectTeamMember(projectId: string, userId: string): Promise<boolean> {
  const members = await projectMembers.findByProjectId(projectId);
  return members.some((m) => m.userId === userId);
}

/** Whether the user may open the project (list, workspace, comments). */
export async function canViewProject(
  auth: { session: { sub: string; role: string } },
  project: ProjectAccessInfo,
): Promise<boolean> {
  if (auth.session.role === "ADMIN") return true;

  const { visibility, createdById } = project;
  const userId = auth.session.sub;

  if (visibility === "PUBLIC") return true;
  if (visibility === "PRIVATE") return createdById === userId;
  return createdById === userId || (await isProjectTeamMember(project.id, userId));
}

/** Whether the user may view a specific task (including project visibility rules). */
export async function canViewTask(
  auth: { session: { sub: string; role: string } },
  task: TaskAccess,
  taskId?: string,
): Promise<boolean> {
  if (auth.session.role === "ADMIN") return true;

  const userId = auth.session.sub;
  if (task.assigneeId === userId || task.createdById === userId) return true;
  if (taskId && (await taskCollaborators.isMember(taskId, userId))) return true;

  if (task.projectId) {
    const project = await getProjectAccessInfo(task.projectId);
    if (!project) return false;

    switch (project.visibility) {
      case "PUBLIC":
        return true;
      case "PRIVATE":
        return task.createdById === userId;
      case "TEAM":
        return (
          project.createdById === userId ||
          (await isProjectTeamMember(task.projectId, userId))
        );
      default:
        return false;
    }
  }

  return false;
}

/** SQL fragment + params for listing projects visible to a non-admin user. */
export function projectVisibilityWhereSql(userId: string): { sql: string; params: string[] } {
  return {
    sql: `(
      p.visibility = 'PUBLIC'
      OR (COALESCE(p.visibility, 'TEAM') = 'PRIVATE' AND p.createdById = ?)
      OR (
        COALESCE(p.visibility, 'TEAM') = 'TEAM'
        AND (
          p.createdById = ?
          OR EXISTS (
            SELECT 1 FROM \`ProjectMember\` pm
            INNER JOIN \`Employee\` e ON e.id = pm.employeeId
            WHERE pm.projectId = p.id AND e.userId = ?
          )
        )
      )
    )`,
    params: [userId, userId, userId],
  };
}

/** SQL fragment + params for listing tasks visible to a non-admin user. */
export function taskVisibilityWhereSql(userId: string): { sql: string; params: string[] } {
  return {
    sql: `(
      t.assigneeId = ?
      OR t.createdById = ?
      OR EXISTS (
        SELECT 1 FROM \`TaskCollaborator\` tc
        WHERE tc.taskId = t.id AND tc.userId = ?
      )
      OR EXISTS (
        SELECT 1 FROM \`Project\` p
        WHERE p.id = t.projectId AND COALESCE(p.visibility, 'TEAM') = 'PUBLIC'
      )
      OR EXISTS (
        SELECT 1 FROM \`Project\` p
        WHERE p.id = t.projectId
          AND COALESCE(p.visibility, 'TEAM') = 'PRIVATE'
          AND t.createdById = ?
      )
      OR EXISTS (
        SELECT 1 FROM \`Project\` p
        WHERE p.id = t.projectId
          AND COALESCE(p.visibility, 'TEAM') = 'TEAM'
          AND (
            p.createdById = ?
            OR EXISTS (
              SELECT 1 FROM \`ProjectMember\` pm
              INNER JOIN \`Employee\` e ON e.id = pm.employeeId
              WHERE pm.projectId = p.id AND e.userId = ?
            )
          )
      )
    )`,
    params: [userId, userId, userId, userId, userId, userId],
  };
}

export async function filterTasksForUser<T extends TaskAccess>(
  tasks: T[],
  auth: { session: { sub: string; role: string } },
  idKey: keyof T & string = "id" as keyof T & string,
): Promise<T[]> {
  if (auth.session.role === "ADMIN") return tasks;
  const out: T[] = [];
  for (const task of tasks) {
    const taskId = idKey in task ? String((task as Record<string, unknown>)[idKey]) : undefined;
    if (await canViewTask(auth, task, taskId)) out.push(task);
  }
  return out;
}
