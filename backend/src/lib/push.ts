import webpush from "web-push";
import { db } from "@/lib/db.js";

type PushPayload = {
  title: string;
  message: string;
  url?: string;
};

const vapidPublic = process.env.VAPID_PUBLIC_KEY;
const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
const vapidSubject = process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";

let configured = false;

function ensureConfigured() {
  if (configured) return true;
  if (!vapidPublic || !vapidPrivate) return false;
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  configured = true;
  return true;
}

export function pushEnabled() {
  return Boolean(vapidPublic && vapidPrivate);
}

export async function upsertPushSubscription(args: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}) {
  await db.pushSubscription.upsert({
    where: { endpoint: args.endpoint },
    create: {
      userId: args.userId,
      endpoint: args.endpoint,
      p256dh: args.p256dh,
      auth: args.auth,
    },
    update: {
      userId: args.userId,
      p256dh: args.p256dh,
      auth: args.auth,
    },
  });
}

export async function removePushSubscription(endpoint: string, userId: string) {
  await db.pushSubscription.deleteMany({
    where: { endpoint, userId },
  });
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  if (!ensureConfigured()) return;
  if (userIds.length === 0) return;

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  });

  const body = JSON.stringify({
    title: payload.title,
    body: payload.message,
    url: payload.url ?? "/inbox",
    tag: "hop-notification",
  });

  await Promise.all(
    subscriptions.map(async (subscription: { endpoint: string; p256dh: string; auth: string }) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          body
        );
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.pushSubscription.deleteMany({ where: { endpoint: subscription.endpoint } });
        }
      }
    })
  );
}
