import { apiJson } from "@/lib/api";

export type InboxFilter = "all" | "task" | "project" | "mention" | "system";

export type InboxMessage = {
  id: string;
  body: string;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
};

export type InboxPriority = "overdue" | "due_soon" | "mention" | "project" | "completed" | "default";

export type InboxGroup = {
  key: string;
  title: string;
  description: string;
  category: InboxFilter;
  priority: InboxPriority;
  alertType: string;
  createdAt: string;
  href: string | null;
  messageIds: string[];
  count: number;
  dismissed: boolean;
};

export function inboxMessageCategory(metadata: Record<string, unknown> | null | undefined): InboxFilter {
  const raw = String(metadata?.category ?? "system").toLowerCase();
  if (raw === "task" || raw === "tasks") return "task";
  if (raw === "project" || raw === "projects") return "project";
  if (raw === "chat" || raw === "mention" || raw === "mentions") return "mention";
  if (raw === "attendance") return "system";
  return "system";
}

export function matchesInboxFilter(metadata: Record<string, unknown> | null | undefined, filter: InboxFilter) {
  if (filter === "all") return true;
  const cat = inboxMessageCategory(metadata);
  if (filter === "mention") return cat === "mention";
  if (filter === "task") return cat === "task";
  if (filter === "project") return cat === "project";
  return cat === "system";
}

export function inboxAlertType(metadata: Record<string, unknown> | null | undefined) {
  return String(metadata?.alertType ?? metadata?.type ?? "INFO").toUpperCase();
}

export function inboxPriority(metadata: Record<string, unknown> | null | undefined): InboxPriority {
  const cat = inboxMessageCategory(metadata);
  const alert = inboxAlertType(metadata);
  const title = String(metadata?.title ?? "").toLowerCase();
  if (cat === "mention") return "mention";
  if (alert === "SUCCESS") return "completed";
  if (alert === "ERROR" || title.includes("overdue")) return "overdue";
  if (alert === "WARNING" || title.includes("due soon") || title.includes("approaching")) return "due_soon";
  if (cat === "project") return "project";
  return "default";
}

export const INBOX_PRIORITY_STYLES: Record<
  InboxPriority,
  { label: string; border: string; bg: string; badge: string; icon: string }
> = {
  overdue: {
    label: "Overdue",
    border: "border-hop-press/40",
    bg: "bg-hop-press/10",
    badge: "bg-hop-press/15 text-[#9a4a12]",
    icon: "text-[#9a4a12]",
  },
  due_soon: {
    label: "Due soon",
    border: "border-hop-press/25",
    bg: "bg-hop-paper",
    badge: "bg-hop-press/10 text-[#9a4a12]",
    icon: "text-[#9a4a12]",
  },
  mention: {
    label: "Mention",
    border: "border-hop-forest/30",
    bg: "bg-hop-mint/15",
    badge: "bg-hop-mint/30 text-hop-forest",
    icon: "text-hop-forest",
  },
  project: {
    label: "Project update",
    border: "border-hop-ink/10",
    bg: "bg-hop-white",
    badge: "bg-hop-paper text-hop-ink",
    icon: "text-hop-forest",
  },
  completed: {
    label: "Completed",
    border: "border-hop-forest/25",
    bg: "bg-hop-mint/15",
    badge: "bg-hop-mint/30 text-hop-forest",
    icon: "text-hop-forest",
  },
  default: {
    label: "System",
    border: "border-hop-ink/10",
    bg: "bg-hop-paper",
    badge: "bg-hop-paper text-hop-slate",
    icon: "text-hop-slate",
  },
};

export function inboxGroupKey(msg: InboxMessage) {
  const meta = msg.metadata ?? {};
  const explicit = meta.groupKey != null ? String(meta.groupKey).trim() : "";
  if (explicit) return explicit;
  const title = String(meta.title ?? msg.body).trim();
  return `${inboxMessageCategory(meta)}:${title.toLowerCase()}`;
}

/** Normalize inbox deep-links so Open always lands on a real route. */
/** Best-effort match when metadata has no deep link (common for older/demo alerts). */
export async function resolveInboxHrefFromContent(group: {
  title: string;
  description: string;
  category: InboxFilter;
  href: string | null;
}): Promise<string | null> {
  if (group.href) return group.href;

  const haystack = `${group.title} ${group.description}`.toLowerCase();
  const stripDemo = (s: string) => s.replace(/^\[demo\]\s*/i, "").trim().toLowerCase();

  try {
    if (group.category === "task" || group.category === "all" || group.category === "system") {
      const { ok, body } = await apiJson<Array<{ id: string; title: string }>>("/api/tasks");
      if (ok && Array.isArray(body.data)) {
        const hit = body.data.find((t) => {
          const title = stripDemo(t.title);
          return title.length > 2 && haystack.includes(title);
        });
        if (hit) return `/tasks/${hit.id}`;
      }
    }
    if (group.category === "project" || group.category === "all" || group.category === "system") {
      const { ok, body } = await apiJson<Array<{ id: string; name: string }>>("/api/projects");
      if (ok && Array.isArray(body.data)) {
        const hit = body.data.find((p) => {
          const name = stripDemo(p.name);
          return name.length > 2 && haystack.includes(name);
        });
        if (hit) return `/projects/${hit.id}`;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function resolveInboxHref(meta: Record<string, unknown> | null | undefined): string | null {
  if (!meta) return null;

  const taskId = meta.taskId != null ? String(meta.taskId).trim() : "";
  if (taskId) return `/tasks/${taskId}`;

  const projectId = meta.projectId != null ? String(meta.projectId).trim() : "";
  if (projectId) return `/projects/${projectId}`;

  const raw =
    typeof meta.href === "string"
      ? meta.href.trim()
      : typeof meta.url === "string"
        ? meta.url.trim()
        : "";
  if (!raw) return null;

  try {
    const u = new URL(raw, "http://local.invalid");
    const path = u.pathname;
    const qProject = u.searchParams.get("projectId");
    if (qProject && (path === "/projects" || path.startsWith("/projects/"))) {
      return `/projects/${qProject}`;
    }
    const qTask = u.searchParams.get("taskId");
    if (qTask && (path === "/tasks" || path.startsWith("/tasks/"))) {
      return `/tasks/${qTask}`;
    }
    if (path.startsWith("/tasks/") || path.startsWith("/projects/") || path.startsWith("/chat")) {
      return `${path}${u.search}${u.hash}`;
    }
    if (path === "/projects" || path === "/tasks" || path === "/dashboard" || path === "/employees") {
      return path;
    }
  } catch {
    /* fall through */
  }

  if (raw.startsWith("/tasks/") || raw.startsWith("/projects/")) {
    return raw;
  }
  if (raw.startsWith("/chat") && (raw.includes("c=") || raw.includes("m="))) {
    return raw;
  }
  // Inbox / notifications self-links are not useful Open targets
  if (
    raw === "/chat" ||
    raw.startsWith("/chat?tab=inbox") ||
    raw === "/inbox" ||
    raw === "/notifications" ||
    raw === "/activity"
  ) {
    return null;
  }
  if (raw.startsWith("/")) return raw;
  return `/${raw}`;
}

export function groupInboxMessages(messages: InboxMessage[]): InboxGroup[] {
  const map = new Map<string, InboxGroup>();
  for (const msg of messages) {
    if (msg.metadata?.inboxDismissed === true) continue;
    const meta = msg.metadata ?? {};
    const key = inboxGroupKey(msg);
    const title = String(meta.title ?? "Notification");
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.messageIds.push(msg.id);
      if (new Date(msg.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
        existing.createdAt = msg.createdAt;
      }
      if (!existing.description.includes(msg.body.trim()) && msg.body.trim()) {
        existing.description = existing.description ? `${existing.description}\n${msg.body.trim()}` : msg.body.trim();
      }
      continue;
    }
    map.set(key, {
      key,
      title,
      description: msg.body.trim(),
      category: inboxMessageCategory(meta),
      priority: inboxPriority(meta),
      alertType: inboxAlertType(meta),
      createdAt: msg.createdAt,
      href: resolveInboxHref(meta),
      messageIds: [msg.id],
      count: 1,
      dismissed: false,
    });
  }
  return [...map.values()].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function countInboxByFilter(messages: InboxMessage[]) {
  const groups = groupInboxMessages(messages);
  const counts: Record<InboxFilter, number> = {
    all: groups.length,
    task: 0,
    project: 0,
    mention: 0,
    system: 0,
  };
  for (const g of groups) {
    if (g.category === "task") counts.task += 1;
    else if (g.category === "project") counts.project += 1;
    else if (g.category === "mention") counts.mention += 1;
    else counts.system += 1;
  }
  return counts;
}

export type InboxTimelineSection = "Today" | "Yesterday" | "Earlier";

export function inboxTimelineSection(dateStr: string): InboxTimelineSection {
  const d = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return "Today";
  if (day.getTime() === yesterday.getTime()) return "Yesterday";
  return "Earlier";
}

export function groupInboxByTimeline(groups: InboxGroup[]) {
  const sections: Record<InboxTimelineSection, InboxGroup[]> = {
    Today: [],
    Yesterday: [],
    Earlier: [],
  };
  for (const g of groups) {
    sections[inboxTimelineSection(g.createdAt)].push(g);
  }
  return sections;
}
