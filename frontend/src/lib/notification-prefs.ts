export type NotificationPrefs = {
  taskReminders: boolean;
  attendanceAlerts: boolean;
  projectUpdates: boolean;
  weeklyDigest: boolean;
};

const STORAGE_KEY = "hop_notification_prefs";

export const defaultNotificationPrefs: NotificationPrefs = {
  taskReminders: true,
  attendanceAlerts: true,
  projectUpdates: true,
  weeklyDigest: false,
};

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultNotificationPrefs;
    return { ...defaultNotificationPrefs, ...JSON.parse(raw) };
  } catch {
    return defaultNotificationPrefs;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}
