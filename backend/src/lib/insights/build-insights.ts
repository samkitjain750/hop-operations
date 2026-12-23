import { db } from "@/lib/db.js";

export type InsightSeverity = "critical" | "warning" | "info" | "success";

export type DashboardInsight = {
  id: string;
  severity: InsightSeverity;
  title: string;
  body: string;
};

const SEVERITY_RANK: Record<InsightSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
  success: 3,
};

function sortInsights(items: DashboardInsight[]) {
  return [...items].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

function todayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

export async function buildDashboardInsights(args: { userId: string; role: "ADMIN" | "EMPLOYEE" }) {
  const { userId, role } = args;
  const isAdmin = role === "ADMIN";
  const now = Date.now();
  const { start: todayStart, end: todayEnd } = todayBounds();
  const weekAhead = now + 7 * 86400000;
  const dueSoonCutoff = now + 48 * 3600000;

  const taskWhere = isAdmin ? {} : { visibilityUserId: userId };
  const projectWhere = isAdmin ? {} : { visibilityUserId: userId };

  const [tasks, projects, unreadCount, todayAttendance, presentToday] = await Promise.all([
    db.task.findMany({ where: taskWhere, include: { subtasks: true } }),
    db.project.findMany({ where: projectWhere }),
    db.notification.count({ where: { userId, isRead: false } }),
    db.attendance.findMany({
      where: { employee: { userId }, checkInAt: { gte: todayStart, lt: todayEnd } },
      take: 1,
    }),
    isAdmin
      ? db.attendance.count({
          where: { checkInAt: { gte: todayStart, lt: todayEnd }, status: { in: ["PRESENT", "LATE"] } },
        })
      : Promise.resolve(0),
  ]);

  const taskList = tasks as Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate?: Date | null;
    timeTakenMinutes?: number;
    subtasks?: Array<{ isDone: boolean }>;
  }>;

  const openTasks = taskList.filter((t) => t.status !== "DONE");
  const insights: DashboardInsight[] = [];

  const overdue = openTasks.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now);
  if (overdue.length > 0) {
    insights.push({
      id: "tasks-overdue",
      severity: "critical",
      title: `${overdue.length} overdue task${overdue.length === 1 ? "" : "s"}`,
      body: `"${overdue[0].title}"${overdue.length > 1 ? ` and ${overdue.length - 1} more` : ""} need immediate attention.`,
    });
  }

  const dueSoon = openTasks.filter((t) => {
    if (!t.dueDate) return false;
    const due = new Date(t.dueDate).getTime();
    return due > now && due <= dueSoonCutoff;
  });
  if (dueSoon.length > 0) {
    insights.push({
      id: "tasks-due-soon",
      severity: "warning",
      title: `${dueSoon.length} due within 48 hours`,
      body: `"${dueSoon[0].title}"${dueSoon.length > 1 ? ` +${dueSoon.length - 1} more` : ""} — plan time before deadlines slip.`,
    });
  }

  const urgent = openTasks.filter((t) => t.priority === "URGENT");
  if (urgent.length > 0) {
    insights.push({
      id: "tasks-urgent",
      severity: "warning",
      title: `${urgent.length} urgent open`,
      body: "High-priority work should be tackled today.",
    });
  }

  const projectList = projects as Array<{
    id: string;
    name: string;
    endDate?: Date | null;
    progress?: number;
    status: string;
  }>;

  const deadlineProjects = projectList.filter((p) => {
    if (!p.endDate || p.status === "COMPLETED" || p.status === "CANCELLED") return false;
    const end = new Date(p.endDate).getTime();
    return end >= now && end <= weekAhead;
  });
  if (deadlineProjects.length > 0) {
    const p = deadlineProjects[0];
    insights.push({
      id: "projects-deadline",
      severity: "warning",
      title: `${deadlineProjects.length} project deadline${deadlineProjects.length === 1 ? "" : "s"} this week`,
      body: `"${p.name}" ends ${new Date(p.endDate!).toLocaleDateString()}${p.progress != null ? ` · ${p.progress}% complete` : ""}.`,
    });
  }

  const heavyTime = openTasks.filter((t) => (t.timeTakenMinutes ?? 0) >= 120);
  if (heavyTime.length > 0) {
    const top = [...heavyTime].sort((a, b) => (b.timeTakenMinutes ?? 0) - (a.timeTakenMinutes ?? 0))[0];
    const hours = Math.round(((top.timeTakenMinutes ?? 0) / 60) * 10) / 10;
    insights.push({
      id: "tasks-time-logged",
      severity: "info",
      title: "Significant time logged",
      body: `"${top.title}" has ${hours}h tracked${heavyTime.length > 1 ? ` · ${heavyTime.length} active tasks with 2h+` : ""}.`,
    });
  }

  const withOpenSubtasks = openTasks.filter(
    (t) => t.subtasks && t.subtasks.length > 0 && t.subtasks.some((s) => !s.isDone),
  );
  if (withOpenSubtasks.length > 0) {
    const t = withOpenSubtasks[0];
    const pending = t.subtasks!.filter((s) => !s.isDone).length;
    insights.push({
      id: "tasks-subtasks",
      severity: "info",
      title: `${withOpenSubtasks.length} task${withOpenSubtasks.length === 1 ? "" : "s"} with open subtasks`,
      body: `"${t.title}" has ${pending} subtask${pending === 1 ? "" : "s"} remaining.`,
    });
  }

  if (unreadCount > 0) {
    insights.push({
      id: "notifications-unread",
      severity: "info",
      title: `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`,
      body: "Review updates so nothing important is missed.",
    });
  }

  const checkedInToday = Array.isArray(todayAttendance) && todayAttendance.length > 0;
  const weekday = new Date().getDay();
  const isWorkday = weekday >= 1 && weekday <= 5;
  if (isWorkday && !checkedInToday) {
    insights.push({
      id: "attendance-missing",
      severity: "info",
      title: "Not checked in today",
      body: "Log attendance to keep your hours accurate.",
    });
  }

  if (isAdmin && presentToday === 0 && isWorkday) {
    insights.push({
      id: "team-absent",
      severity: "warning",
      title: "No check-ins yet today",
      body: "Team attendance hasn't started — follow up if it's a workday.",
    });
  } else if (isAdmin && presentToday > 0) {
    insights.push({
      id: "team-present",
      severity: "info",
      title: `${presentToday} checked in today`,
      body: "Live attendance is tracking across the team.",
    });
  }

  if (insights.length === 0) {
    if (openTasks.length === 0 && taskList.length > 0) {
      insights.push({
        id: "all-clear",
        severity: "success",
        title: "All tasks complete",
        body: `${taskList.length} task${taskList.length === 1 ? "" : "s"} closed — workload is clear.`,
      });
    } else if (openTasks.length === 0) {
      insights.push({
        id: "all-clear",
        severity: "success",
        title: "On track",
        body: "No open tasks or critical risks right now.",
      });
    } else {
      insights.push({
        id: "all-clear",
        severity: "success",
        title: "On track",
        body: `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} with no overdue or urgent risks.`,
      });
    }
  }

  return sortInsights(insights).slice(0, 5);
}
