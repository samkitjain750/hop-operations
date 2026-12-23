import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { buildDashboardInsights } from "@/lib/insights/build-insights.js";

export const dashboardRouter = Router();

dashboardRouter.get("/insights", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const insights = await buildDashboardInsights({
    userId: auth.session.sub,
    role: auth.session.role,
  });

  return ok(res, insights);
});

dashboardRouter.get("/summary", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const isAdmin = auth.session.role === "ADMIN";
  const userId = auth.session.sub;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [projectCount, taskCount, doneTaskCount, notificationCount, attendance] = await Promise.all([
    db.project.count({ where: isAdmin ? {} : { createdById: userId } }),
    db.task.count({ where: isAdmin ? {} : { OR: [{ assigneeId: userId }, { createdById: userId }] } }),
    db.task.count({
      where: isAdmin
        ? { status: "DONE" }
        : {
            status: "DONE",
            OR: [{ assigneeId: userId }, { createdById: userId }],
          },
    }),
    db.notification.count({ where: isAdmin ? {} : { userId } }),
    db.attendance.aggregate({
      _sum: { totalMinutes: true },
      where: isAdmin ? { checkInAt: { gte: monthStart } } : { employee: { userId }, checkInAt: { gte: monthStart } },
    }),
  ]);

  const totalHours = Number(((attendance._sum.totalMinutes ?? 0) / 60).toFixed(1));
  const metrics = isAdmin
    ? [
        { label: "Total Projects", value: String(projectCount), delta: "All teams", trend: "up" as const },
        { label: "Total Tasks", value: String(taskCount), delta: `${doneTaskCount} completed`, trend: "up" as const },
        { label: "Notifications", value: String(notificationCount), delta: "All users", trend: "up" as const },
        { label: "Attendance Hours", value: `${totalHours}h`, delta: "This month", trend: "up" as const },
      ]
    : [
        { label: "My Projects", value: String(projectCount), delta: "Owned by me", trend: "up" as const },
        { label: "My Tasks", value: String(taskCount), delta: `${doneTaskCount} completed`, trend: "up" as const },
        { label: "My Notifications", value: String(notificationCount), delta: "Inbox", trend: "up" as const },
        { label: "My Attendance", value: `${totalHours}h`, delta: "This month", trend: "up" as const },
      ];

  return ok(res, { metrics, role: auth.session.role });
});
