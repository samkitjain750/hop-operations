import cron from "node-cron";
import { db } from "@/lib/db.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";

let started = false;

async function sendWeeklyDigest() {
  const users = (await db.user.findMany()).filter((u) => u.isActive);
  const tasks = await db.task.findMany();
  const pending = tasks.filter((t) => t.status !== "DONE").length;
  const overdue = tasks.filter((t) => {
    if (!t.dueDate || t.status === "DONE") return false;
    return new Date(t.dueDate as Date) < new Date();
  }).length;

  for (const user of users) {
    const assigned = tasks.filter((t) => t.assigneeId === user.id);
    const myPending = assigned.filter((t) => t.status !== "DONE").length;
    if (myPending === 0 && user.role !== "ADMIN") continue;

    await notifyUsers([user.id], {
      title: "Weekly HOP digest",
      message:
        user.role === "ADMIN"
          ? `Team: ${pending} open tasks, ${overdue} overdue.`
          : `You have ${myPending} open task(s).`,
      type: "INFO",
      url: "/dashboard",
      category: "digest",
    });
  }
}

export function ensureWeeklyDigestCronStarted() {
  if (started || process.env.DISABLE_WEEKLY_DIGEST === "true") return;
  started = true;
  cron.schedule("0 9 * * 1", () => {
    void sendWeeklyDigest().catch((error) => console.error("[cron] weekly digest failed:", error));
  });
}
