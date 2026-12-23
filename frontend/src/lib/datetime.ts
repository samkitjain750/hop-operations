/** Site-wide 12-hour clock formatting with zero-padded hours/minutes (e.g. 01:02 pm). */

function toDate(value?: string | Date | null): Date | null {
  if (value == null || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function to12HourParts(d: Date) {
  const h24 = d.getHours();
  const period = h24 >= 12 ? "pm" : "am";
  let hour = h24 % 12;
  if (hour === 0) hour = 12;
  return { hour, minute: d.getMinutes(), second: d.getSeconds(), period };
}

/** Zero-padded 12h clock: 01:02 pm (optional seconds). */
export function formatTime(value?: string | Date | null, withSeconds = false): string {
  const d = toDate(value);
  if (!d) return "";
  const { hour, minute, second, period } = to12HourParts(d);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  if (withSeconds) {
    const ss = String(second).padStart(2, "0");
    return `${hh}:${mm}:${ss} ${period}`;
  }
  return `${hh}:${mm} ${period}`;
}

export function formatDateTime(value?: string | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  const dateStr = d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return `${dateStr}, ${formatTime(d)}`;
}

export function formatDateTimeShort(value?: string | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  const dateStr = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${dateStr}, ${formatTime(d)}`;
}

export function formatDateTimeMedium(value?: string | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  const dateStr = d.toLocaleDateString(undefined, { dateStyle: "medium" });
  return `${dateStr}, ${formatTime(d)}`;
}

export function formatDateTimeWeekday(value?: string | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  const dateStr = d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${dateStr}, ${formatTime(d)}`;
}

export function formatDate(value?: string | Date | null, options?: Intl.DateTimeFormatOptions): string {
  const d = toDate(value);
  if (!d) return "";
  return d.toLocaleDateString(undefined, options);
}
