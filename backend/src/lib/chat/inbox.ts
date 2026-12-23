import { db } from "@/lib/db.js";
import { queryOne } from "@/lib/db/connection.js";
import { getIo } from "@/lib/socket.js";
import { inboxCategoryFromMetadata, inboxPriorityScore, sortInboxMessages } from "@/lib/chat/inbox-utils.js";

function categoryFromLegacyNotification(notification: {
  taskId?: string | null;
  title: string;
  message: string;
}) {
  const text = `${notification.title} ${notification.message}`.toLowerCase();
  if (notification.taskId || text.includes("task") || text.includes("deadline")) return "task";
  if (text.includes("attendance") || text.includes("check in") || text.includes("check-out") || text.includes("check out")) {
    return "attendance";
  }
  if (text.includes("project")) return "project";
  return "system";
}

let systemSenderId: string | null = null;

async function getSystemSenderId() {
  if (systemSenderId) return systemSenderId;
  const admins = (await db.user.findMany({ where: { role: "ADMIN" } })).filter((u) => u.isActive);
  systemSenderId = admins[0]?.id ?? (await db.user.findMany({})).find((u) => u.isActive)?.id ?? null;
  if (!systemSenderId) throw new Error("No active user for system messages");
  return systemSenderId;
}

async function inboxSystemAlertExists(
  inboxId: string,
  opts: { title: string; taskId?: string; legacyNotificationId?: string },
) {
  if (opts.legacyNotificationId) {
    const byLegacy = await queryOne<{ id: string }>(
      `SELECT id FROM \`ChatMessage\`
       WHERE conversationId = ? AND deletedAt IS NULL
         AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.legacyNotificationId')) = ?
       LIMIT 1`,
      [inboxId, opts.legacyNotificationId],
    );
    if (byLegacy) return true;
  }
  if (opts.taskId) {
    const byTask = await queryOne<{ id: string }>(
      `SELECT id FROM \`ChatMessage\`
       WHERE conversationId = ? AND deletedAt IS NULL AND messageType = 'SYSTEM'
         AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.title')) = ?
         AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.taskId')) = ?
       LIMIT 1`,
      [inboxId, opts.title, opts.taskId],
    );
    if (byTask) return true;
  }
  return false;
}

export async function postInboxMessage(
  userId: string,
  title: string,
  body: string,
  meta: Record<string, unknown> = {},
) {
  const inbox = await db.conversation.ensureInbox(userId);
  const alertType = (meta.alertType ?? meta.type ?? "INFO") as string;
  const message = await db.chatMessage.create({
    conversationId: inbox.id,
    senderId: await getSystemSenderId(),
    body,
    messageType: "SYSTEM",
    metadata: {
      ...meta,
      title,
      system: true,
      alertType,
      priority: inboxPriorityScore({ alertType }),
      category: inboxCategoryFromMetadata(meta),
    },
  });
  const io = getIo();
  io?.to(`user:${userId}`).emit("chat:message", { conversationId: inbox.id, message });
  io?.to(`user:${userId}`).emit("chat:inbox", {
    conversationId: inbox.id,
    unreadCount: 1,
    preview: title,
  });
  return message;
}

export async function notifyInbox(
  userId: string,
  payload: {
    title: string;
    message: string;
    type?: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
    taskId?: string;
    category?: string;
    href?: string;
    /** @deprecated Legacy Notification table — unified inbox is the source of truth */
    createNotification?: boolean;
  },
) {
  const inbox = await db.conversation.ensureInbox(userId);
  let legacyNotificationId: string | undefined;
  if (payload.createNotification === true) {
    const created = await db.notification.create({
      data: {
        userId,
        taskId: payload.taskId ?? null,
        title: payload.title,
        message: payload.message,
        type: payload.type ?? "INFO",
      },
    });
    legacyNotificationId = created.id;
  }
  if (
    await inboxSystemAlertExists(inbox.id, {
      title: payload.title,
      taskId: payload.taskId,
      legacyNotificationId,
    })
  ) {
    return null;
  }
  const href =
    payload.href ??
    (payload.taskId ? `/tasks/${payload.taskId}` : undefined);
  return postInboxMessage(userId, payload.title, payload.message, {
    category: payload.category ?? "system",
    taskId: payload.taskId,
    ...(href ? { href } : {}),
    alertType: payload.type ?? "INFO",
    legacyNotificationId,
  });
}

async function resolveLegacyNotificationLink(n: {
  taskId?: string | null;
  title: string;
  message: string;
}): Promise<{ taskId?: string; projectId?: string; href?: string }> {
  if (n.taskId) {
    return { taskId: String(n.taskId), href: `/tasks/${n.taskId}` };
  }
  const haystack = `${n.title} ${n.message}`.toLowerCase();
  const tasks = await db.task.findMany({ select: { id: true, title: true }, take: 300 });
  const taskHit = tasks.find((t) => {
    const title = String((t as { title?: string }).title ?? "")
      .replace(/^\[demo\]\s*/i, "")
      .trim()
      .toLowerCase();
    return title.length > 2 && haystack.includes(title);
  }) as { id?: string } | undefined;
  if (taskHit?.id) {
    return { taskId: String(taskHit.id), href: `/tasks/${taskHit.id}` };
  }
  const projects = await db.project.findMany({ select: { id: true, name: true }, take: 200 });
  const projectHit = projects.find((p) => {
    const name = String((p as { name?: string }).name ?? "")
      .replace(/^\[demo\]\s*/i, "")
      .trim()
      .toLowerCase();
    return name.length > 2 && haystack.includes(name);
  }) as { id?: string } | undefined;
  if (projectHit?.id) {
    return { projectId: String(projectHit.id), href: `/projects/${projectHit.id}` };
  }
  return {};
}

/** Copies legacy `Notification` rows into the per-user chat inbox (once per notification). */
export async function syncInboxFromNotifications(userId: string) {
  const inbox = await db.conversation.ensureInbox(userId);
  const legacy = (
    await db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    })
  ).reverse();
  if (!legacy.length) return;

  for (const n of legacy) {
    const category = categoryFromLegacyNotification(n);
    const title = n.title;
    const taskId = n.taskId != null ? String(n.taskId) : undefined;
    if (await inboxSystemAlertExists(inbox.id, { title, taskId, legacyNotificationId: n.id })) continue;

    const link = await resolveLegacyNotificationLink(n);
    await postInboxMessage(userId, n.title, n.message, {
      category,
      taskId: link.taskId ?? n.taskId ?? undefined,
      projectId: link.projectId,
      ...(link.href ? { href: link.href } : {}),
      alertType: n.type ?? "INFO",
      legacyNotificationId: n.id,
    });
  }
}

function inboxUnreadGroupKey(msg: {
  body?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  const meta = msg.metadata ?? {};
  const explicit = meta.groupKey != null ? String(meta.groupKey).trim() : "";
  if (explicit) return explicit;
  const category = inboxCategoryFromMetadata(meta);
  const title = String(meta.title ?? msg.body ?? "Notification").trim().toLowerCase();
  return `${category}:${title}`;
}

/**
 * Unread inbox count as unique notification groups (matches the Inbox UI cards).
 * Excludes dismissed/read; raw conversation unread over-counts duplicate alerts.
 */
export async function countInboxUnread(userId: string) {
  const inbox = await db.conversation.ensureInbox(userId);
  const members = await db.conversation.getMembers(inbox.id);
  const me = members.find((m) => m.userId === userId);
  const lastReadAt = me?.lastReadAt ? new Date(me.lastReadAt) : null;
  const messages = await db.chatMessage.findByConversation(inbox.id, userId, 500);
  const groups = new Set<string>();
  for (const m of messages) {
    const meta = (m.metadata ?? {}) as Record<string, unknown>;
    if (meta.inboxDismissed === true || meta.inboxRead === true) continue;
    if (String(m.senderId) === userId) continue;
    const created = new Date(m.createdAt);
    if (lastReadAt && created.getTime() <= lastReadAt.getTime()) continue;
    groups.add(inboxUnreadGroupKey({ body: m.body, metadata: meta }));
  }
  return groups.size;
}

export async function getInboxForUser(userId: string, limit = 80) {
  await syncInboxFromNotifications(userId);
  const inbox = await db.conversation.ensureInbox(userId);
  const messages = await db.chatMessage.findByConversation(inbox.id, userId, limit);
  const sorted = sortInboxMessages(
    messages.filter((m) => (m.metadata as Record<string, unknown> | null)?.inboxDismissed !== true) as Array<{
      createdAt: Date;
      metadata?: Record<string, unknown> | null;
    }>,
  ) as typeof messages;
  return {
    conversationId: inbox.id,
    messages: sorted,
    unreadCount: await countInboxUnread(userId),
  };
}

export { sortInboxMessages, inboxCategoryFromMetadata, inboxPriorityScore };
