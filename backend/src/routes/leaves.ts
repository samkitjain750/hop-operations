import { Router } from "express";
import { db } from "@/lib/db.js";
import { logActivity } from "@/lib/activity.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth, requireRole } from "@/lib/guards.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { validateLeaveRange } from "@/lib/leave-validation.js";

export const leavesRouter = Router();

leavesRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const where =
    auth.session.role === "ADMIN"
      ? undefined
      : { userId: auth.session.sub };

  const rows = await db.leave.findMany({ where });
  return ok(res, rows);
});

leavesRouter.post("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const body = req.body ?? {};
  const fromDate = String(body.fromDate ?? "").trim();
  const toDate = String(body.toDate ?? "").trim();
  const reason = String(body.reason ?? "").trim();
  const targetUserId =
    auth.session.role === "ADMIN" && body.userId ? String(body.userId) : auth.session.sub;

  if (!reason) return fail(res, "reason is required");
  const range = validateLeaveRange(fromDate, toDate);
  if (!range.ok) return fail(res, range.message);

  const user = await db.user.findUnique({ where: { id: targetUserId } });
  if (!user?.isActive) return fail(res, "User not found", 404);

  const created = await db.leave.create({
    data: { userId: targetUserId, fromDate, toDate, reason },
  });

  if (auth.session.role !== "ADMIN") {
    const admins = (await db.user.findMany({ where: { role: "ADMIN" } })).filter((a) => a.isActive);
    await notifyUsers(
      admins.map((a) => a.id),
      {
        title: "New leave request",
        message: `${user.fullName} requested leave ${fromDate} → ${toDate}`,
        type: "INFO",
        category: "attendance",
        url: "/employees",
      },
    );
  }

  await logActivity({
    userId: auth.session.sub,
    action: `requested leave ${fromDate} → ${toDate}`,
    entityType: "LEAVE",
    entityId: created.id,
  });

  return ok(res, created, 201);
});

leavesRouter.patch("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  const id = String(req.body?.id ?? "");
  const status = String(req.body?.status ?? "").toUpperCase();
  if (!id) return fail(res, "Leave id is required");
  if (!["APPROVED", "REJECTED"].includes(status)) {
    return fail(res, "status must be APPROVED or REJECTED");
  }

  const existing = await db.leave.findUnique({ where: { id } });
  if (!existing) return fail(res, "Leave request not found", 404);
  if (existing.status !== "PENDING") return fail(res, "Leave request already reviewed", 409);

  const updated = await db.leave.update({
    where: { id },
    data: {
      status,
      reviewedById: auth.session.sub,
      reviewedAt: new Date(),
    },
  });

  await notifyUsers([existing.userId], {
    title: status === "APPROVED" ? "Leave approved" : "Leave rejected",
    message: `Your leave ${existing.fromDate} → ${existing.toDate} was ${status.toLowerCase()}.`,
    type: status === "APPROVED" ? "SUCCESS" : "WARNING",
    category: "attendance",
    url: "/employees",
  });

  await logActivity({
    userId: auth.session.sub,
    action: `${status === "APPROVED" ? "approved" : "rejected"} leave ${existing.fromDate} → ${existing.toDate}`,
    entityType: "LEAVE",
    entityId: id,
  });

  return ok(res, updated);
});
