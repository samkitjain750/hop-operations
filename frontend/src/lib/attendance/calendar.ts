export function formatDayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** First 6:00 AM local time strictly after check-in (matches backend auto-close). */
export function autoCloseAtForCheckIn(checkInAt: Date): Date {
  const close = new Date(checkInAt);
  close.setHours(6, 0, 0, 0);
  if (checkInAt.getTime() >= close.getTime()) {
    close.setDate(close.getDate() + 1);
  }
  return close;
}

export function effectiveSessionEnd(
  checkInAt: Date | string,
  checkOutAt: Date | string | null | undefined,
  now = new Date(),
): Date {
  const start = new Date(checkInAt);
  if (checkOutAt) return new Date(checkOutAt);
  const autoCloseAt = autoCloseAtForCheckIn(start);
  return now.getTime() < autoCloseAt.getTime() ? now : autoCloseAt;
}

export function localTodayKey(date = new Date()) {
  return formatDayKey(date);
}

export function isSunday(year: number, month: number, day: number) {
  return new Date(year, month, day).getDay() === 0;
}

/** Default Sunday = holiday; API status (check-in) wins when present. */
export function resolveCalendarDayStatus(
  dayKey: string,
  year: number,
  month: number,
  day: number,
  byDay: Map<string, string>,
): string | undefined {
  const fromApi = byDay.get(dayKey);
  if (fromApi) return fromApi;
  if (isSunday(year, month, day)) return "HOLIDAY";
  return undefined;
}

export type MonthAttendanceStats = {
  workdaysDue: number;
  attended: number;
  absent: number;
  missed: number;
  late: number;
  present: number;
  rate: number;
};

/** Month-to-date: Mon–Sat workdays from the 1st through today; Sundays excluded. */
export function computeMonthAttendanceStats(
  calendarByDay: Map<string, string>,
  referenceDate: Date = new Date(),
): MonthAttendanceStats {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const today = referenceDate.getDate();

  let workdaysDue = 0;
  let attended = 0;
  let absent = 0;
  let missed = 0;
  let late = 0;
  let present = 0;

  for (let d = 1; d <= today; d++) {
    const date = new Date(year, month, d);
    if (date.getDay() === 0) continue;

    workdaysDue++;
    const status = calendarByDay.get(formatDayKey(date));

    if (status === "PRESENT") {
      attended++;
      present++;
    } else if (status === "LATE") {
      attended++;
      late++;
    } else if (status === "ON_BREAK") {
      attended++;
    } else if (status === "ABSENT") {
      absent++;
    } else {
      missed++;
    }
  }

  const rate = workdaysDue === 0 ? 0 : Number(((attended / workdaysDue) * 100).toFixed(1));

  return { workdaysDue, attended, absent, missed, late, present, rate };
}

export const ATTENDANCE_STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ON_BREAK: "On break",
  ABSENT: "Absent",
  HOLIDAY: "Holiday",
  NOT_CHECKED_IN: "Not checked in",
};

export function attendanceStatusLabel(status?: string | null): string {
  if (!status) return ATTENDANCE_STATUS_LABEL.NOT_CHECKED_IN;
  return ATTENDANCE_STATUS_LABEL[status] ?? status.replace(/_/g, " ").toLowerCase();
}

export function formatBreakMinutes(minutes?: number) {
  const value = Math.max(0, minutes ?? 0);
  if (value < 60) return `${value}m`;
  const hours = Math.floor(value / 60);
  const remaining = value % 60;
  return remaining === 0 ? `${hours}h` : `${hours}h ${remaining}m`;
}
