/** Format date as YYYY-MM-DD in local time */
export function formatDayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isSunday(date: Date) {
  return date.getDay() === 0;
}

/**
 * Mark Sundays without attendance as HOLIDAY.
 * Check-ins on Sunday (PRESENT/LATE/etc.) are kept — they override the default holiday.
 */
export function applySundayHolidays(calendarByDay: Map<string, string>, monthStart: Date, monthEnd: Date) {
  const cursor = new Date(monthStart);
  while (cursor < monthEnd) {
    if (isSunday(cursor)) {
      const day = formatDayKey(cursor);
      if (!calendarByDay.has(day)) {
        calendarByDay.set(day, "HOLIDAY");
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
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

/**
 * Month-to-date attendance: workdays (Mon–Sat) from the 1st through today.
 * Sundays are holidays and excluded from the denominator. Unlogged workdays = missed.
 */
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
    if (isSunday(date)) continue;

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
