import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { taskCollaborators } from "@/lib/db/taskCollaborators.js";
import { getTaskForAccess } from "@/lib/tasks/access.js";

/** Task notifications go only to creator, assignee, collaborators — not project members generally. */
export async function getTaskParticipantIds(
  taskId: string,
  options?: { excludeUserIds?: string[]; includeWatchers?: boolean },
): Promise<string[]> {
  const task = await getTaskForAccess(taskId);
  if (!task) return [];

  const ids = new Set<string>();
  if (task.createdById) ids.add(task.createdById);
  if (task.assigneeId) ids.add(task.assigneeId);

  const members = await taskCollaborators.findByTaskId(taskId);
  for (const m of members) {
    if (!options?.includeWatchers && m.role === "WATCHER") continue;
    ids.add(m.userId);
  }

  for (const id of options?.excludeUserIds ?? []) ids.delete(id);
  return [...ids];
}

export async function notifyTaskParticipants(
  taskId: string,
  actorId: string,
  payload: {
    title: string;
    message: string;
    type?: "INFO" | "WARNING" | "ERROR" | "SUCCESS";
    alertType?: string;
  },
  excludeIds: string[] = [],
) {
  const userIds = await getTaskParticipantIds(taskId, {
    excludeUserIds: [actorId, ...excludeIds],
    includeWatchers: true,
  });
  if (!userIds.length) return;
  await notifyUsers(userIds, {
    title: payload.title,
    message: payload.message,
    type: payload.type ?? "INFO",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}

export async function notifyTaskAssigned(taskId: string, title: string, assigneeId: string, actorId: string) {
  if (assigneeId === actorId) return;
  await notifyUsers([assigneeId], {
    title: "Assigned to you",
    message: `Task "${title}" has been assigned to you.`,
    type: "INFO",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}

export async function notifyTaskCollaboratorsAdded(
  taskId: string,
  title: string,
  userIds: string[],
  actorId: string,
) {
  const targets = userIds.filter((id) => id !== actorId);
  if (!targets.length) return;
  await notifyUsers(targets, {
    title: "Added as collaborator",
    message: `You were added as a collaborator on "${title}".`,
    type: "INFO",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}

export async function notifyTaskCompleted(taskId: string, title: string, actorId: string) {
  await notifyTaskParticipants(
    taskId,
    actorId,
    {
      title: "Task completed",
      message: `Task "${title}" was marked complete.`,
      type: "SUCCESS",
    },
  );
}

export async function notifyTaskDueSoon(taskId: string, title: string, hoursLabel: string, userIds: string[]) {
  if (!userIds.length) return;
  await notifyUsers(userIds, {
    title: hoursLabel === "24 hours" ? "Due soon" : "Deadline approaching",
    message: `Task "${title}" is due within ${hoursLabel}.`,
    type: "WARNING",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}

export async function notifyTaskOverdue(taskId: string, title: string, userIds: string[]) {
  if (!userIds.length) return;
  await notifyUsers(userIds, {
    title: "Overdue",
    message: `Task "${title}" is overdue.`,
    type: "ERROR",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}

export async function notifyTaskMentioned(
  taskId: string,
  userIds: string[],
  messagePreview: string,
  actorId: string,
) {
  const targets = userIds.filter((id) => id !== actorId);
  if (!targets.length) return;
  await notifyUsers(targets, {
    title: "Mentioned in comment",
    message: messagePreview.slice(0, 120),
    type: "INFO",
    url: `/tasks/${taskId}`,
    category: "task",
    taskId,
  });
}
