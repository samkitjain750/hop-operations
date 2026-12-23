/** Shared small UI helpers — use these instead of re-implementing per component. */

export function initials(name?: string | null): string {
  const parts = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export type DueState = "none" | "overdue" | "today" | "soon" | "later";

/** Whole days from today (local) to the due date: negative = overdue. */
export function daysUntil(value?: string | Date | null): number | null {
  if (!value) return null;
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(due);
  end.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

/** One wording for deadlines everywhere: "Overdue 3d", "Due today", "Due tomorrow", "Due in 5d", "No due date". */
export function dueLabel(value?: string | Date | null): { text: string; state: DueState } {
  const d = daysUntil(value);
  if (d === null) return { text: "No due date", state: "none" };
  if (d < 0) return { text: `Overdue ${Math.abs(d)}d`, state: "overdue" };
  if (d === 0) return { text: "Due today", state: "today" };
  if (d === 1) return { text: "Due tomorrow", state: "soon" };
  return { text: `Due in ${d}d`, state: d <= 3 ? "soon" : "later" };
}

export function dueToneClass(state: DueState): string {
  if (state === "overdue") return "text-[#9a4a12]";
  if (state === "today" || state === "soon") return "text-hop-forest";
  return "text-hop-slate";
}
