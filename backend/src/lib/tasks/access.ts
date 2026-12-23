import { db } from "@/lib/db.js";
import {
  canViewTask,
  type TaskAccess,
} from "@/lib/projects/access.js";

export type { TaskAccess };

export async function getTaskForAccess(taskId: string): Promise<TaskAccess | null> {
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: { assigneeId: true, createdById: true, projectId: true },
  });
  if (!task || typeof task !== "object") return null;
  const row = task as Record<string, unknown>;
  if (row.createdById == null) return null;
  return {
    assigneeId: row.assigneeId != null ? String(row.assigneeId) : null,
    createdById: String(row.createdById),
    projectId: row.projectId != null ? String(row.projectId) : null,
  };
}

export async function canAccessTask(
  auth: { session: { sub: string; role: string } },
  task: TaskAccess,
  taskId?: string,
) {
  return canViewTask(auth, task, taskId);
}
