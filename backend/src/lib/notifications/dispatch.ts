import { db } from "@/lib/db.js";
import { query } from "@/lib/db/connection.js";
import { notifyInbox } from "@/lib/chat/inbox.js";
import { isEmailConfigured, sendNotificationEmail } from "@/lib/email.js";
import { sendPushToUsers } from "@/lib/push.js";

export type NotificationCategory = "task" | "attendance" | "project" | "digest" | "chat" | "system";

export type NotificationPayload = {
  title: string;
  message: string;
  type?: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
  url?: string;
  taskId?: string;
  /** When set, respects user notification preferences */
  category?: NotificationCategory;
};

function emailNotificationsEnabled() {
  if (process.env.NOTIFY_EMAIL === "false") return false;
  return isEmailConfigured();
}

async function filterByPreferences(userIds: string[], category?: NotificationCategory) {
  if (!category) return userIds;
  const prefsMap = await db.notificationPreference.findManyByUserIds(userIds);
  return userIds.filter((id) => {
    const prefs = prefsMap.get(id);
    if (!prefs) return true;
    if (category === "task") return prefs.taskReminders;
    if (category === "attendance") return prefs.attendanceAlerts;
    if (category === "project") return prefs.projectUpdates;
    if (category === "digest") return prefs.weeklyDigest;
    return true;
  });
}

async function resolveUserEmails(userIds: string[]) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map<string, string>();

  const placeholders = unique.map(() => "?").join(", ");
  const rows = await query<{ id: string; email: string }>(
    `SELECT id, email FROM \`User\` WHERE id IN (${placeholders}) AND isActive = true`,
    unique,
  );
  return new Map(rows.map((row) => [String(row.id), String(row.email)]));
}

async function sendEmailsToUsers(userIds: string[], payload: NotificationPayload) {
  if (!emailNotificationsEnabled()) return;

  const emails = await resolveUserEmails(userIds);
  await Promise.all(
    [...emails.entries()].map(([, email]) =>
      sendNotificationEmail({
        to: email,
        title: payload.title,
        message: payload.message,
        type: payload.type,
        url: payload.url,
      }).catch((error) => {
        console.error(`[email] Failed to notify ${email}:`, error);
      }),
    ),
  );
}

/** Delivers to unified chat inbox, then push + email. */
export async function notifyUsers(userIds: string[], payload: NotificationPayload) {
  const ids = await filterByPreferences([...new Set(userIds.filter(Boolean))], payload.category);
  if (ids.length === 0) return;

  const href = payload.url?.startsWith("/") ? payload.url : payload.url ? `/${payload.url}` : "/inbox";

  await Promise.all(
    ids.map((userId) =>
      notifyInbox(userId, {
        title: payload.title,
        message: payload.message,
        type: payload.type,
        href,
        taskId: payload.taskId,
        category: payload.category ?? "system",
        createNotification: true,
      }),
    ),
  );

  await Promise.all([
    sendPushToUsers(ids, { title: payload.title, message: payload.message, url: href }),
    sendEmailsToUsers(ids, { ...payload, url: href }),
  ]);
}
