import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { getInboxForUser } from "@/lib/chat/inbox.js";

async function inboxUnreadCount(userId: string) {
  const inbox = await getInboxForUser(userId, 1);
  return inbox.unreadCount;
}
import { notifyUsers } from "@/lib/notifications/dispatch.js";

export const notificationsRouter = Router();

notificationsRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const userId = req.query.userId ? String(req.query.userId) : undefined;
  const notifications = await db.notification.findMany({
    where: auth.session.role === "ADMIN" ? (userId ? { userId } : {}) : { userId: auth.session.sub },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, notifications);
});

notificationsRouter.head("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const unread =
    auth.session.role === "ADMIN"
      ? await db.notification.count({ where: { isRead: false } })
      : await inboxUnreadCount(auth.session.sub);
  res.setHeader("x-unread-count", String(unread));
  return res.status(200).end();
});

notificationsRouter.post("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.title || !body.message) return fail(res, "title and message are required");
    if (auth.session.role !== "ADMIN" && body.userId && body.userId !== auth.session.sub) {
      return fail(res, "Forbidden", 403);
    }
    const userId = auth.session.role === "ADMIN" ? (body.userId ?? auth.session.sub) : auth.session.sub;
    await notifyUsers([userId], {
      title: body.title,
      message: body.message,
      type: (body.type ?? "INFO") as "INFO" | "SUCCESS" | "WARNING" | "ERROR",
      url: "/inbox",
      category: "system",
    });
    const inbox = await getInboxForUser(userId, 1);
    const latest = inbox.messages[inbox.messages.length - 1];
    return ok(res, latest ?? { delivered: true }, 201);
  } catch {
    return fail(res, "Unable to create notification", 500);
  }
});

notificationsRouter.patch("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (body.markAllAsRead) {
      const where =
        auth.session.role === "ADMIN"
          ? body.userId
            ? { userId: body.userId, isRead: false }
            : { isRead: false }
          : { userId: auth.session.sub, isRead: false };
      const updated = await db.notification.updateMany({
        where,
        data: { isRead: true },
      });
      return ok(res, { updatedCount: updated.count });
    }

    if (!body.id) return fail(res, "Notification id is required");
    const existing = await db.notification.findUnique({
      where: { id: body.id },
      select: { id: true, userId: true },
    });
    if (!existing) return fail(res, "Notification not found", 404);

    const canUpdate = auth.session.role === "ADMIN" || existing.userId === auth.session.sub;
    if (!canUpdate) return fail(res, "Forbidden", 403);

    if (
      auth.session.role !== "ADMIN" &&
      (typeof body.title !== "undefined" ||
        typeof body.message !== "undefined" ||
        typeof body.type !== "undefined" ||
        typeof body.userId !== "undefined")
    ) {
      return fail(res, "Forbidden", 403);
    }

    const updated = await db.notification.update({
      where: { id: body.id },
      data: {
        ...(body.title ? { title: body.title } : {}),
        ...(body.message ? { message: body.message } : {}),
        ...(body.type ? { type: body.type } : {}),
        ...(typeof body.isRead === "boolean" ? { isRead: body.isRead } : {}),
        ...(body.userId ? { userId: body.userId } : {}),
      },
    });
    return ok(res, updated);
  } catch {
    return fail(res, "Unable to update notification", 500);
  }
});

notificationsRouter.delete("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  if (auth.session.role !== "ADMIN") return fail(res, "Forbidden", 403);
  const id = String(req.query.id ?? "");
  if (!id) return fail(res, "Notification id is required");

  try {
    await db.notification.delete({ where: { id } });
    return ok(res, { deleted: true });
  } catch {
    return fail(res, "Unable to delete notification", 500);
  }
});
