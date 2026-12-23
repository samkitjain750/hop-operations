import { Router } from "express";
import { ok, fail } from "@/lib/api.js";
import { pingDatabase } from "@/lib/db/connection.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import { authRouter } from "@/routes/auth.js";
import { employeesRouter } from "@/routes/employees.js";
import { usersRouter } from "@/routes/users.js";
import { tasksRouter } from "@/routes/tasks.js";
import { projectsRouter } from "@/routes/projects.js";
import { financeRouter } from "@/routes/finance.js";
import { notificationsRouter } from "@/routes/notifications.js";
import { profileRouter } from "@/routes/profile.js";
import { searchRouter } from "@/routes/search.js";
import { dashboardRouter } from "@/routes/dashboard.js";
import { attendanceRouter } from "@/routes/attendance.js";
import { activityLogsRouter } from "@/routes/activity-logs.js";
import { pushSubscriptionsRouter } from "@/routes/push-subscriptions.js";
import { leavesRouter } from "@/routes/leaves.js";
import { notificationPrefsRouter } from "@/routes/notification-prefs.js";
import { chatRouter } from "@/routes/chat.js";
import { filesRouter } from "@/routes/files.js";
import { driveRouter } from "@/routes/drive.js";

export const apiRouter = Router();

apiRouter.get("/health", async (_req, res) => {
  try {
    await pingDatabase();
    return ok(res, { api: true, database: true });
  } catch (error) {
    return fail(res, getPublicErrorMessage(error), 503);
  }
});

apiRouter.use("/auth", authRouter);
apiRouter.use("/employees", employeesRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/tasks", tasksRouter);
apiRouter.use("/projects", projectsRouter);
apiRouter.use("/finance", financeRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/profile", profileRouter);
apiRouter.use("/search", searchRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/attendance", attendanceRouter);
apiRouter.use("/activity-logs", activityLogsRouter);
apiRouter.use("/push-subscriptions", pushSubscriptionsRouter);
apiRouter.use("/leaves", leavesRouter);
apiRouter.use("/notification-prefs", notificationPrefsRouter);
apiRouter.use("/chat", chatRouter);
apiRouter.use("/files", filesRouter);
apiRouter.use("/drive", driveRouter);
