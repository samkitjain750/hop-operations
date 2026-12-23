import cron from "node-cron";
import { closeStaleAttendanceSessions } from "@/lib/attendance/auto-close.js";

declare global {
  // eslint-disable-next-line no-var
  var __attendanceAutoCloseCronStarted__: boolean | undefined;
}

export function ensureAttendanceAutoCloseCronStarted() {
  if (global.__attendanceAutoCloseCronStarted__) return;

  // Every 15 minutes — catches forgotten sessions soon after 6:00 AM.
  cron.schedule("*/15 * * * *", () => {
    void closeStaleAttendanceSessions().catch((error) =>
      console.error("[cron] attendance auto-close failed:", error),
    );
  });

  // Also run once on boot for any leftover open sessions.
  void closeStaleAttendanceSessions().catch((error) =>
    console.error("[cron] attendance auto-close (startup) failed:", error),
  );

  global.__attendanceAutoCloseCronStarted__ = true;
}
