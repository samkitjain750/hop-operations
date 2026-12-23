import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";

export const notificationPrefsRouter = Router();

notificationPrefsRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const prefs = await db.notificationPreference.findUnique({
    where: { userId: auth.session.sub },
  });
  return ok(res, prefs);
});

notificationPrefsRouter.put("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const body = req.body ?? {};
  const data: Record<string, boolean> = {};
  for (const key of ["taskReminders", "attendanceAlerts", "projectUpdates", "weeklyDigest"] as const) {
    if (typeof body[key] === "boolean") data[key] = body[key];
  }
  if (Object.keys(data).length === 0) {
    return fail(res, "No preference fields provided");
  }

  const prefs = await db.notificationPreference.upsert({
    where: { userId: auth.session.sub },
    data,
  });
  return ok(res, prefs);
});
