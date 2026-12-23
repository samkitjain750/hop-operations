import { Router } from "express";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { removePushSubscription, upsertPushSubscription } from "@/lib/push.js";

export const pushSubscriptionsRouter = Router();

pushSubscriptionsRouter.post("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    const endpoint = String(body?.endpoint ?? "").trim();
    const p256dh = String(body?.keys?.p256dh ?? "").trim();
    const authKey = String(body?.keys?.auth ?? "").trim();
    if (!endpoint || !p256dh || !authKey) {
      return fail(res, "Invalid push subscription payload", 400);
    }
    await upsertPushSubscription({
      userId: auth.session.sub,
      endpoint,
      p256dh,
      auth: authKey,
    });
    return ok(res, { subscribed: true });
  } catch {
    return fail(res, "Unable to save push subscription", 500);
  }
});

pushSubscriptionsRouter.delete("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    const endpoint = String(body?.endpoint ?? "").trim();
    if (!endpoint) return fail(res, "Endpoint is required", 400);
    await removePushSubscription(endpoint, auth.session.sub);
    return ok(res, { unsubscribed: true });
  } catch {
    return fail(res, "Unable to remove push subscription", 500);
  }
});
