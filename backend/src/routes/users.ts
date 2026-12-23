import { Router } from "express";
import { logActivity } from "@/lib/activity.js";
import { ok, fail } from "@/lib/api.js";
import { db } from "@/lib/db.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { requireAuth, requireRole } from "@/lib/guards.js";

function mapUserListItem(u: {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  avatarPath?: string | null;
}) {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    avatarUrl: getAvatarUrl(u.avatarPath ?? null),
  };
}

export const usersRouter = Router();

usersRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  if (auth.session.role === "ADMIN") {
    const users = await db.user.findMany({
      select: { id: true, fullName: true, email: true, role: true, isActive: true, avatarPath: true },
      orderBy: { createdAt: "desc" },
    });
    return ok(res, users.map(mapUserListItem));
  }

  const users = await db.user.findMany({
    select: { id: true, fullName: true, email: true, role: true, isActive: true, avatarPath: true },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, users.filter((u) => u.isActive).map(mapUserListItem));
});

usersRouter.patch("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  const body = req.body;
  const user = await db.user.update({
    where: { id: body.id },
    data: { isActive: Boolean(body.isActive) },
    select: { id: true, fullName: true, email: true, role: true, isActive: true },
  });
  if (!user) return fail(res, "User not found", 404);
  await logActivity({
    userId: auth.session.sub,
    action: `${user.isActive ? "unblocked" : "blocked"} ${user.fullName}`,
    entityType: "EMPLOYEE",
    entityId: user.id,
  });
  return ok(res, user);
});
