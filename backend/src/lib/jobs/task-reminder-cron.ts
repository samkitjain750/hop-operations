import cron from "node-cron";
import { db } from "@/lib/db.js";
import {
  getTaskParticipantIds,
  notifyTaskDueSoon,
  notifyTaskOverdue,
} from "@/lib/tasks/notifications.js";

declare global {
  // eslint-disable-next-line no-var
  var __taskReminderCronStarted__: boolean | undefined;
}

async function runTaskReminders() {
  const now = new Date();
  const tasks = (await db.task.findMany({
    where: {
      dueDate: { not: null },
      status: { not: "DONE" },
      assigneeId: { not: null },
    },
  })) as Array<{
    id: string;
    title: string;
    dueDate: Date | null;
    assigneeId: string | null;
    createdById: string;
    reminderOneDaySent: boolean;
    reminderTwoDaySent: boolean;
    reminderOverdueSent: boolean;
  }>;

  for (const task of tasks) {
    if (!task.dueDate || !task.assigneeId) continue;
    const diffHours = (task.dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);
    const participantIds = await getTaskParticipantIds(task.id, { includeWatchers: true });

    if (diffHours <= 48 && diffHours > 24 && !task.reminderTwoDaySent) {
      await notifyTaskDueSoon(task.id, task.title, "2 days", participantIds);
      await db.task.update({ where: { id: task.id }, data: { reminderTwoDaySent: true } });
    }

    if (diffHours <= 24 && diffHours >= 0 && !task.reminderOneDaySent) {
      await notifyTaskDueSoon(task.id, task.title, "24 hours", participantIds);
      await db.task.update({ where: { id: task.id }, data: { reminderOneDaySent: true } });
    }

    if (diffHours < 0 && !task.reminderOverdueSent) {
      await notifyTaskOverdue(task.id, task.title, participantIds);
      await db.task.update({ where: { id: task.id }, data: { reminderOverdueSent: true } });
    }
  }
}

export function ensureTaskReminderCronStarted() {
  if (global.__taskReminderCronStarted__) return;

  cron.schedule("0 * * * *", () => {
    void runTaskReminders();
  });
  global.__taskReminderCronStarted__ = true;
}
