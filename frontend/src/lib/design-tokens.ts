import { cn } from "@/lib/utils";

/** HOP Operations — clean web-app tokens */
export const hop = {
  page: "mx-auto w-full max-w-6xl space-y-4 pb-6",
  surface: "hop-ticket",
  surfaceMuted: "rounded-xl border border-hop-ink/10 bg-hop-paper",
  divider: "border-hop-ink/10",
  text: {
    pageTitle: "font-display text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-hop-ink",
    sectionTitle: "font-display text-base font-semibold tracking-tight text-hop-ink",
    label: "text-xs font-medium text-hop-slate",
    body: "text-sm text-hop-ink",
    muted: "text-sm text-hop-slate",
    caption: "text-xs text-hop-slate",
    display: "font-display font-bold tracking-[-0.02em] text-hop-ink",
    meta: "text-xs tabular-nums text-hop-slate",
  },
  input:
    "h-9 rounded-lg border-hop-ink/12 bg-hop-white text-sm text-hop-ink placeholder:text-hop-slate focus-visible:border-hop-forest focus-visible:ring-1 focus-visible:ring-hop-forest/25",
  select:
    "h-9 rounded-lg border border-hop-ink/12 bg-hop-white px-2.5 text-sm text-hop-ink",
  accent: "forest",
} as const;

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export function priorityBadgeClass(priority: TaskPriority) {
  const map: Record<TaskPriority, string> = {
    LOW: "hop-stamp border-hop-ink/15 bg-hop-paper text-hop-slate",
    MEDIUM:
      "hop-stamp border-hop-ink/15 bg-hop-white text-hop-ink",
    HIGH: "hop-stamp border-hop-press/40 bg-hop-press/10 text-[#9a4a12]",
    URGENT: "hop-stamp border-hop-press bg-hop-press text-hop-ink",
  };
  return map[priority] ?? map.MEDIUM;
}

export function statusBadgeClass(status: string) {
  if (status === "DONE" || status === "APPROVED" || status === "PRESENT")
    return "hop-stamp border-hop-forest/30 bg-hop-mint/35 text-hop-forest";
  if (status === "REJECTED" || status === "ABSENT")
    return "hop-stamp border-rose-700/40 bg-rose-100 text-rose-900";
  if (status === "PENDING" || status === "ON_BREAK" || status === "LATE")
    return "hop-stamp border-hop-press/40 bg-hop-press/10 text-[#9a4a12]";
  if (status === "IN_PROGRESS" || status === "REVIEW")
    return "hop-stamp border-hop-forest/30 bg-hop-mint/25 text-hop-forest";
  return "hop-stamp border-hop-ink/15 bg-hop-paper text-hop-slate";
}

export function cnHop(...parts: (string | undefined | false)[]) {
  return cn(...parts);
}
