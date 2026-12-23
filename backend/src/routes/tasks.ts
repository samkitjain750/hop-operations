import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import { canAccessTask, getTaskForAccess } from "@/lib/tasks/access.js";
import { getProjectAccessInfo, canViewProject } from "@/lib/projects/access.js";
import { taskCollaborators } from "@/lib/db/taskCollaborators.js";
import { registerTaskWorkspaceRoutes } from "@/routes/task-workspace.js";
import { logTaskActivity } from "@/lib/tasks/activity.js";
import { getTaskPermissions } from "@/lib/tasks/permissions.js";
import {
  notifyTaskAssigned,
  notifyTaskCollaboratorsAdded,
  notifyTaskCompleted,
} from "@/lib/tasks/notifications.js";
import { syncTaskDriveFolderPlacement } from "@/lib/drive/provision.js";

async function notifyTaskAssignedLegacy(taskId: string, title: string, assigneeId: string, actorId: string) {
  await notifyTaskAssigned(taskId, title, assigneeId, actorId);
}

export const tasksRouter = Router();
registerTaskWorkspaceRoutes(tasksRouter);

tasksRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const tasks = await db.task.findMany({
    where:
      auth.session.role === "ADMIN"
        ? {}
        : { visibilityUserId: auth.session.sub },
    include: { assignee: true, project: true, subtasks: true },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, tasks);
});

tasksRouter.post("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.title) return fail(res, "Title is required");

    const assigneeId = body.assigneeId ? String(body.assigneeId).trim() : null;
    if (!assigneeId) return fail(res, "Assignee is required");

    const projectId = body.projectId ? String(body.projectId).trim() : null;

    if (projectId) {
      const project = await getProjectAccessInfo(projectId);
      if (!project) return fail(res, "Project not found", 404);
      if (!(await canViewProject(auth, project))) return fail(res, "Forbidden", 403);
    }

    const task = await db.task.create({
      data: {
        title: String(body.title).trim(),
        description: body.description ? String(body.description) : null,
        status: body.status ?? "TODO",
        priority: body.priority ?? "MEDIUM",
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        estimatedHours: body.estimatedHours != null && body.estimatedHours !== "" ? Number(body.estimatedHours) : null,
        assigneeId,
        projectId: projectId || null,
        createdById: auth.session.sub,
      },
    });

    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: `created task "${task.title}"`,
        entityType: "TASK",
        entityId: task.id,
      },
    });

    if (task.assigneeId && task.assigneeId !== auth.session.sub) {
      await notifyTaskAssignedLegacy(task.id, task.title, task.assigneeId, auth.session.sub);
    }

    const collaboratorIds = Array.isArray(body.collaboratorIds)
      ? (body.collaboratorIds as string[]).map(String).filter((id) => id !== assigneeId)
      : [];
    const memberSet = new Set(collaboratorIds);
    memberSet.add(assigneeId);
    memberSet.add(auth.session.sub);
    const members = [...memberSet].map((userId, i) => ({
      userId,
      role: userId === auth.session.sub ? ("OWNER" as const) : ("CONTRIBUTOR" as const),
      sortOrder: i,
    }));
    if (members.length) await taskCollaborators.replaceForTask(task.id, members);

    const notifyCollabIds = collaboratorIds.filter((id) => id !== auth.session.sub && id !== assigneeId);
    if (notifyCollabIds.length) {
      await notifyTaskCollaboratorsAdded(task.id, task.title, notifyCollabIds, auth.session.sub);
    }

    return ok(res, { ...task, subtasks: [] }, 201);
  } catch (error) {
    console.error("[tasks POST]", error);
    return fail(res, getPublicErrorMessage(error), 500);
  }
});

tasksRouter.patch("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.id) return fail(res, "Task id is required");

    const existingRow = await db.task.findUnique({
      where: { id: body.id },
      select: { status: true },
    });
    if (!existingRow) return fail(res, "Task not found", 404);

    const existing = await getTaskForAccess(body.id);
    if (!existing) return fail(res, "Task not found", 404);

    if (!(await canAccessTask(auth, existing, body.id))) return fail(res, "Forbidden", 403);

    const perms = await getTaskPermissions(auth, existing, body.id);
    const privilegedKeys = [
      "title",
      "description",
      "status",
      "priority",
      "dueDate",
      "estimatedHours",
      "timeTakenMinutes",
      "assigneeId",
      "projectId",
    ];
    if (!perms.canManageTask && privilegedKeys.some((k) => body[k] !== undefined)) {
      return fail(res, "You do not have permission to edit this task.", 403);
    }
    if (body.assigneeId !== undefined && !perms.canChangeAssignee) {
      return fail(res, "You cannot change the assignee.", 403);
    }

    if (body.projectId) {
      const project = await getProjectAccessInfo(String(body.projectId));
      if (!project) return fail(res, "Project not found", 404);
      if (!(await canViewProject(auth, project))) return fail(res, "Forbidden", 403);
    }

    const nextAssigneeId =
      body.assigneeId !== undefined
        ? body.assigneeId
          ? String(body.assigneeId).trim()
          : null
        : existing.assigneeId ?? null;

    const status = body.status;
    const dueDate =
      body.dueDate !== undefined ? (body.dueDate ? new Date(body.dueDate) : null) : undefined;
    const estimatedHours = body.estimatedHours !== undefined ? Number(body.estimatedHours) : undefined;
    const timeTakenMinutes =
      body.timeTakenMinutes !== undefined ? Math.max(0, Math.round(Number(body.timeTakenMinutes) || 0)) : undefined;
    const completedAt = status === "DONE" ? new Date() : status ? null : undefined;

    const updated = await db.task.update({
      where: { id: body.id },
      data: {
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.description !== undefined ? { description: body.description || null } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
        ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId || null } : {}),
        ...(body.projectId !== undefined ? { projectId: body.projectId || null } : {}),
        ...(status ? { status } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(estimatedHours !== undefined ? { estimatedHours } : {}),
        ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
        ...(completedAt !== undefined ? { completedAt } : {}),
        ...(body.jobSpecs !== undefined
          ? {
              jobSpecs:
                body.jobSpecs == null
                  ? null
                  : typeof body.jobSpecs === "string"
                    ? body.jobSpecs
                    : JSON.stringify(body.jobSpecs),
            }
          : {}),
      },
      include: { assignee: true, project: true, subtasks: true },
    });

    if (!updated) return fail(res, "Unable to update task", 500);
    if (body.title !== undefined || body.projectId !== undefined) void syncTaskDriveFolderPlacement(String(updated.id));

    if (
      body.assigneeId !== undefined &&
      nextAssigneeId &&
      nextAssigneeId !== existing.assigneeId &&
      nextAssigneeId !== auth.session.sub
    ) {
      await notifyTaskAssignedLegacy(String(updated.id), String(updated.title), nextAssigneeId, auth.session.sub);
    }

    if (status === "DONE" && String(existingRow.status) !== "DONE") {
      await notifyTaskCompleted(String(updated.id), String(updated.title), auth.session.sub);
    }

    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: `updated task "${updated.title}"`,
        entityType: "TASK",
        entityId: updated.id,
      },
    });

    return ok(res, updated);
  } catch {
    return fail(res, "Unable to update task", 500);
  }
});

tasksRouter.delete("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const id = String(req.query.id ?? "");
  if (!id) return fail(res, "Task id is required");

  const existing = await getTaskForAccess(id);
  if (!existing) return fail(res, "Task not found", 404);

  if (!(await canAccessTask(auth, existing, id))) return fail(res, "Forbidden", 403);

  const perms = await getTaskPermissions(auth, existing, id);
  if (!perms.canDeleteTask) return fail(res, "You do not have permission to delete this task.", 403);

  try {
    await db.task.delete({ where: { id } });
    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: "deleted a task",
        entityType: "TASK",
        entityId: id,
      },
    });
    return ok(res, { deleted: true });
  } catch {
    return fail(res, "Unable to delete task", 500);
  }
});

tasksRouter.post("/subtasks", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const { taskId, title, timeTakenMinutes } = req.body ?? {};
    if (!taskId || !title?.trim()) return fail(res, "Task id and subtask title are required");

    const task = await getTaskForAccess(String(taskId));
    if (!task) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, task, String(taskId)))) return fail(res, "Forbidden", 403);
    const perms = await getTaskPermissions(auth, task, String(taskId));
    if (!perms.canLogWork && timeTakenMinutes !== undefined && Number(timeTakenMinutes) > 0) {
      return fail(res, "Only the assignee can log work hours.", 403);
    }

    const subtask = await db.taskSubtask.create({
      data: {
        taskId: String(taskId),
        title: String(title).trim(),
        timeTakenMinutes: timeTakenMinutes !== undefined ? Math.max(0, Number(timeTakenMinutes) || 0) : 0,
        createdById: auth.session.sub,
      },
    });
    await db.taskSubtask.syncTaskTimeTaken(String(taskId));
    await logTaskActivity(String(taskId), auth.session.sub, `added subtask "${subtask.title}"`, {
      subtaskId: subtask.id,
      title: subtask.title,
    });

    const updated = await db.task.findUnique({
      where: { id: String(taskId) },
      include: { assignee: true, project: true, subtasks: true },
    });

    return ok(res, { subtask, task: updated }, 201);
  } catch {
    return fail(res, "Unable to create subtask", 500);
  }
});

tasksRouter.patch("/subtasks", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const { id, title, isDone, timeTakenMinutes } = req.body ?? {};
    if (!id) return fail(res, "Subtask id is required");

    const row = await db.taskSubtask.update({
      where: { id: String(id) },
      data: {
        ...(title !== undefined ? { title: String(title).trim() } : {}),
        ...(isDone !== undefined ? { isDone: Boolean(isDone) } : {}),
        ...(timeTakenMinutes !== undefined ? { timeTakenMinutes: Math.max(0, Number(timeTakenMinutes) || 0) } : {}),
      },
    });
    if (!row) return fail(res, "Subtask not found", 404);

    const task = await getTaskForAccess(row.taskId);
    if (!task || !(await canAccessTask(auth, task, row.taskId))) return fail(res, "Forbidden", 403);
    const perms = await getTaskPermissions(auth, task, row.taskId);
    if (timeTakenMinutes !== undefined && !perms.canLogWork) {
      return fail(res, "Only the assignee can log work hours.", 403);
    }

    await db.taskSubtask.syncTaskTimeTaken(row.taskId);

    if (isDone !== undefined) {
      await logTaskActivity(
        row.taskId,
        auth.session.sub,
        isDone ? `completed subtask "${row.title}"` : `reopened subtask "${row.title}"`,
        { subtaskId: row.id, title: row.title },
      );
    } else if (title !== undefined || timeTakenMinutes !== undefined) {
      await logTaskActivity(row.taskId, auth.session.sub, `updated subtask "${row.title}"`, {
        subtaskId: row.id,
        title: row.title,
      });
    }

    const updated = await db.task.findUnique({
      where: { id: row.taskId },
      include: { assignee: true, project: true, subtasks: true },
    });

    return ok(res, { subtask: row, task: updated });
  } catch {
    return fail(res, "Unable to update subtask", 500);
  }
});

tasksRouter.delete("/subtasks", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const id = String(req.query.id ?? "");
  if (!id) return fail(res, "Subtask id is required");

  try {
    const subtask = await db.taskSubtask.findUnique({ where: { id } });
    if (!subtask) return fail(res, "Subtask not found", 404);

    const task = await getTaskForAccess(subtask.taskId);
    if (!task || !(await canAccessTask(auth, task, subtask.taskId))) return fail(res, "Forbidden", 403);

    await db.taskSubtask.delete({ where: { id } });
    await db.taskSubtask.syncTaskTimeTaken(subtask.taskId);
    await logTaskActivity(subtask.taskId, auth.session.sub, `removed subtask "${subtask.title}"`, {
      subtaskId: subtask.id,
      title: subtask.title,
    });

    const updated = await db.task.findUnique({
      where: { id: subtask.taskId },
      include: { assignee: true, project: true, subtasks: true },
    });

    return ok(res, { task: updated });
  } catch {
    return fail(res, "Unable to delete subtask", 500);
  }
});
