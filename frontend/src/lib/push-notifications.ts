import { apiFetch } from "@/lib/api";

function vapidPublicKey() {
  return String(import.meta.env.VITE_VAPID_PUBLIC_KEY ?? "")
    .trim()
    .replace(/^"|"$/g, "");
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export type PushUiStatus =
  | "unsupported"
  | "missing_key"
  | "denied"
  | "default"
  | "subscribed"
  | "unsubscribed";

export async function getPushRegistration() {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
}

async function currentSubscription() {
  const reg = await getPushRegistration();
  if (!reg) return null;
  await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function getPushUiStatus(): Promise<PushUiStatus> {
  if (!pushSupported()) return "unsupported";
  if (!vapidPublicKey()) return "missing_key";
  if (Notification.permission === "denied") return "denied";
  const sub = await currentSubscription();
  if (sub) return "subscribed";
  if (Notification.permission === "granted") return "unsubscribed";
  return "default";
}

export async function enablePushNotifications(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) {
    return { ok: false, message: "This browser does not support push notifications." };
  }
  const key = vapidPublicKey();
  if (!key) {
    return { ok: false, message: "Push is not configured (missing VITE_VAPID_PUBLIC_KEY)." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: "Notification permission was blocked." };
  }

  const reg = await getPushRegistration();
  if (!reg) return { ok: false, message: "Could not register the notification service worker." };
  await navigator.serviceWorker.ready;

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint ?? "";
  const p256dh = json.keys?.p256dh ?? "";
  const auth = json.keys?.auth ?? "";
  if (!endpoint || !p256dh || !auth) {
    return { ok: false, message: "Could not create a push subscription." };
  }

  const res = await apiFetch("/api/push-subscriptions", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint, keys: { p256dh, auth } }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    return { ok: false, message: body?.message ?? "Could not save push subscription." };
  }

  return { ok: true, message: "Phone and desktop alerts are on." };
}

export async function disablePushNotifications(): Promise<{ ok: boolean; message: string }> {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: true, message: "Push alerts are already off." };

  const endpoint = subscription.endpoint;
  await apiFetch("/api/push-subscriptions", {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  }).catch(() => null);

  await subscription.unsubscribe().catch(() => null);
  return { ok: true, message: "Push alerts turned off." };
}

/** Re-sync subscription after login when permission was already granted. */
export async function ensurePushSubscriptionIfGranted() {
  if (!pushSupported() || !vapidPublicKey()) return;
  if (Notification.permission !== "granted") return;
  try {
    await enablePushNotifications();
  } catch {
    /* ignore */
  }
}
