import "@/lib/load-env.js";
import http from "node:http";
import { app } from "./app.js";
import { initSocket } from "@/lib/socket.js";
import { ensureTaskReminderCronStarted } from "@/lib/jobs/task-reminder-cron.js";
import { ensureWeeklyDigestCronStarted } from "@/lib/jobs/weekly-digest-cron.js";
import { ensureAttendanceAutoCloseCronStarted } from "@/lib/jobs/attendance-auto-close-cron.js";

const port = Number(process.env.PORT ?? 3023);
ensureTaskReminderCronStarted();
ensureWeeklyDigestCronStarted();
ensureAttendanceAutoCloseCronStarted();

const server = http.createServer(app);
initSocket(server);

process.on("unhandledRejection", (reason) => {
  console.error("[api] unhandled rejection:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("[api] uncaught exception:", error);
});

server.listen(port, () => console.log(`API + WebSocket at http://localhost:${port}`));
