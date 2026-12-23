import { formatTime } from "@/lib/datetime";

/** Local YYYY-MM-DD for date inputs */
export function dueDateInputValue(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Date-only values are stored at midnight, either local or UTC depending on when they were saved. */
function isDateOnly(date: Date): boolean {
  const localMidnight = date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0;
  const utcMidnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
  return localMidnight || utcMidnight;
}

/** Local HH:mm for time inputs (empty if legacy date-only at midnight) */
export function dueTimeInputValue(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  if (isDateOnly(date)) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

const DEFAULT_DUE_TIME = "17:00";

/** Combine form date/time into ISO string for the API */
export function combineDueDateTime(date: string, time: string): string | undefined {
  const datePart = date.trim();
  if (!datePart) return undefined;
  const timePart = time.trim() || DEFAULT_DUE_TIME;
  const [y, mo, day] = datePart.split("-").map(Number);
  const [h, min] = timePart.split(":").map(Number);
  if (!y || !mo || !day || Number.isNaN(h) || Number.isNaN(min)) return undefined;
  return new Date(y, mo - 1, day, h, min, 0, 0).toISOString();
}

export function parseDueFromForm(form: FormData): string | undefined {
  const date = String(form.get("dueDate") ?? "").trim();
  const time = String(form.get("dueTime") ?? "").trim();
  return combineDueDateTime(date, time);
}

export function formatDueDisplay(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dateStr = date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (isDateOnly(date)) {
    return dateStr;
  }
  const timeStr = formatTime(date);
  return `${dateStr} · ${timeStr}`;
}
