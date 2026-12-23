export type InboxAlertType = "INFO" | "SUCCESS" | "WARNING" | "ERROR";

export function inboxPriorityScore(metadata: Record<string, unknown> | null | undefined) {
  const t = String(metadata?.alertType ?? metadata?.type ?? "INFO").toUpperCase();
  if (t === "ERROR") return 0;
  if (t === "WARNING") return 1;
  if (t === "SUCCESS") return 2;
  return 3;
}

export function sortInboxMessages<T extends { createdAt: Date | string; metadata?: Record<string, unknown> | null }>(
  messages: T[],
) {
  return [...messages].sort((a, b) => {
    const p = inboxPriorityScore(a.metadata) - inboxPriorityScore(b.metadata);
    if (p !== 0) return p;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function inboxCategoryFromMetadata(metadata: Record<string, unknown> | null | undefined) {
  const raw = String(metadata?.category ?? "system").toLowerCase();
  if (raw === "task" || raw === "tasks") return "task";
  if (raw === "attendance") return "attendance";
  if (raw === "project" || raw === "projects") return "project";
  if (raw === "chat") return "chat";
  if (raw === "mention" || raw === "mentions") return "chat";
  return "system";
}
