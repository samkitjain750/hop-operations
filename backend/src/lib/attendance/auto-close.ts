import { execute, query } from "@/lib/db/connection.js";
import type { RowDataPacket } from "mysql2";

/** First 6:00 AM local time strictly after check-in. */
export function autoCloseAtForCheckIn(checkInAt: Date): Date {
  const close = new Date(checkInAt);
  close.setHours(6, 0, 0, 0);
  if (checkInAt.getTime() >= close.getTime()) {
    close.setDate(close.getDate() + 1);
  }
  return close;
}

/**
 * End time used for hour math: real checkout, or now (if still before 6am close),
 * or the 6am auto-close boundary (forgotten sessions stop accruing).
 */
export function effectiveSessionEnd(
  checkInAt: Date,
  checkOutAt: Date | null | undefined,
  now = new Date(),
): Date {
  if (checkOutAt) return new Date(checkOutAt);
  const autoCloseAt = autoCloseAtForCheckIn(checkInAt);
  return now.getTime() < autoCloseAt.getTime() ? now : autoCloseAt;
}

function durationMinutes(start: Date, end: Date) {
  if (end < start) return 0;
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
}

function resolveBreakMinutes(
  breakStartAt: Date | null | undefined,
  breakEndAt: Date | null | undefined,
  referenceEnd: Date,
) {
  if (!breakStartAt) return 0;
  const end = breakEndAt ?? referenceEnd;
  return durationMinutes(new Date(breakStartAt), end);
}

function finalizeStatus(checkInAt: Date, status: string) {
  if (status === "ABSENT" || status === "HOLIDAY") return status;
  const minutes = checkInAt.getHours() * 60 + checkInAt.getMinutes();
  return minutes >= 11 * 60 + 15 ? "LATE" : "PRESENT";
}

/** Persist auto check-out for any open session past its 6:00 AM close. */
export async function closeStaleAttendanceSessions(now = new Date()) {
  const open = await query<RowDataPacket>(
    `SELECT id, checkInAt, breakStartAt, breakEndAt, status, notes
     FROM \`Attendance\`
     WHERE checkOutAt IS NULL AND status <> 'ABSENT'`,
  );

  let closed = 0;
  for (const row of open) {
    const checkInAt = new Date(row.checkInAt);
    const autoCloseAt = autoCloseAtForCheckIn(checkInAt);
    if (now.getTime() < autoCloseAt.getTime()) continue;

    const breakMinutes = resolveBreakMinutes(
      row.breakStartAt ? new Date(row.breakStartAt) : null,
      row.breakEndAt ? new Date(row.breakEndAt) : null,
      autoCloseAt,
    );
    const totalMinutes = Math.max(0, durationMinutes(checkInAt, autoCloseAt) - breakMinutes);
    const overtimeHours = Math.max(0, totalMinutes / 60 - 8);
    const note = "Auto-closed at 6:00 AM";
    const existingNotes = row.notes != null ? String(row.notes).trim() : "";
    const notes =
      existingNotes.includes("Auto-closed at 6:00")
        ? existingNotes
        : existingNotes
          ? `${existingNotes} · ${note}`.slice(0, 191)
          : note;

    const breakEndAt =
      row.breakStartAt && !row.breakEndAt ? autoCloseAt : row.breakEndAt ? new Date(row.breakEndAt) : null;

    await execute(
      `UPDATE \`Attendance\`
       SET checkOutAt = ?, totalMinutes = ?, overtimeHours = ?, status = ?, notes = ?, breakEndAt = ?
       WHERE id = ? AND checkOutAt IS NULL`,
      [
        autoCloseAt,
        totalMinutes,
        overtimeHours,
        finalizeStatus(checkInAt, String(row.status)),
        notes,
        breakEndAt,
        String(row.id),
      ],
    );
    closed += 1;
  }

  if (closed > 0) {
    console.log(`[attendance] auto-closed ${closed} open session(s) at 6:00 AM rule`);
  }
  return closed;
}

export async function ensureAttendanceAutoClosed(now = new Date()) {
  await closeStaleAttendanceSessions(now);
}
