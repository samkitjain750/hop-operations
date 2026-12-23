import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PushEnableCard } from "@/components/notifications/push-enable-card";
import { defaultNotificationPrefs, type NotificationPrefs } from "@/lib/notification-prefs";

const OPTIONS: Array<[keyof NotificationPrefs, string]> = [
  ["taskReminders", "Task reminders"],
  ["attendanceAlerts", "Attendance alerts"],
  ["projectUpdates", "Project updates"],
  ["weeklyDigest", "Weekly digest email"],
];

/** Device alerts + email preferences. Available to every role. */
export function NotificationPrefsForm() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(defaultNotificationPrefs);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiFetch("/api/notification-prefs", { credentials: "include", cache: "no-store" })
      .then((res) => res.json().then((body) => ({ res, body })))
      .then(({ res, body }) => {
        if (cancelled || !res.ok || !body.success) return;
        setPrefs({
          taskReminders: body.data.taskReminders,
          attendanceAlerts: body.data.attendanceAlerts,
          projectUpdates: body.data.projectUpdates,
          weeklyDigest: body.data.weeklyDigest,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/notification-prefs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(prefs),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        toast.error(body.message ?? "Could not save notification preferences");
        return;
      }
      toast.success("Notification preferences saved");
    } catch {
      toast.error("Network error while saving preferences");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PushEnableCard />
      <form onSubmit={onSubmit} className="space-y-2.5">
        {OPTIONS.map(([key, label]) => (
          <label
            key={key}
            className="flex cursor-pointer items-center justify-between rounded-lg border border-hop-ink/10 bg-hop-paper px-3 py-2.5"
          >
            <span className="text-sm text-hop-ink">{label}</span>
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
              className="h-4 w-4 accent-hop-forest"
            />
          </label>
        ))}
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save preferences"}
        </Button>
      </form>
    </div>
  );
}
