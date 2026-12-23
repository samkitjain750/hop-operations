import type { Request, Response } from "express";
import { fail } from "@/lib/api.js";
import { getSession, refreshAuthCookie } from "@/lib/session.js";
import { db } from "@/lib/db.js";
import type { UserRole } from "@/types/index.js";

export async function requireAuth(req: Request, res: Response) {
  const session = getSession(req);
  if (!session) {
    fail(res, "Unauthorized", 401);
    return null;
  }

  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { isActive: true, role: true, email: true },
  });
  if (!user?.isActive) {
    fail(res, "Unauthorized", 401);
    return null;
  }

  // Prefer live DB role so demotions take effect without waiting for JWT expiry.
  const liveSession = {
    ...session,
    role: user.role as UserRole,
    email: user.email ?? session.email,
  };
  refreshAuthCookie(res, liveSession);

  return { session: liveSession };
}

export async function requireRole(req: Request, res: Response, roles: UserRole[]) {
  const auth = await requireAuth(req, res);
  if (!auth) return null;
  if (!roles.includes(auth.session.role)) {
    fail(res, "Forbidden", 403);
    return null;
  }
  return auth;
}
