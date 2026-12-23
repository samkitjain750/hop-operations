import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushUiStatus,
  type PushUiStatus,
} from "@/lib/push-notifications";
import { toast } from "sonner";

const STATUS_COPY: Record<PushUiStatus, string> = {
  unsupported: "This browser cannot show system notifications.",
  missing_key: "Push keys are not configured on this install.",
  denied: "Notifications are blocked in browser settings.",
  default: "Turn on to get alerts in your phone or desktop notification panel.",
  unsubscribed: "Permission is granted — enable to sync this device.",
  subscribed: "This device will show HOP alerts in the system notification panel.",
};

export function PushEnableCard() {
  const [status, setStatus] = useState<PushUiStatus>("default");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setStatus(await getPushUiStatus());
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onEnable() {
    setBusy(true);
    const result = await enablePushNotifications();
    setBusy(false);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    await refresh();
  }

  async function onDisable() {
    setBusy(true);
    const result = await disablePushNotifications();
    setBusy(false);
    toast.success(result.message);
    await refresh();
  }

  const canEnable = status === "default" || status === "unsubscribed";

  return (
    <div className="rounded-xl border border-hop-ink/10 bg-hop-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-hop-ink">Device notifications</p>
          <p className="mt-1 text-sm text-hop-slate">{STATUS_COPY[status]}</p>
          {status === "unsupported" ? (
            <p className="mt-2 text-xs text-hop-slate">
              On iPhone, add HOP to your Home Screen first, then enable alerts.
            </p>
          ) : null}
        </div>
        {status === "subscribed" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={busy}
            onClick={() => void onDisable()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellOff className="h-3.5 w-3.5" />}
            Turn off
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={busy || !canEnable}
            onClick={() => void onEnable()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
            Enable alerts
          </Button>
        )}
      </div>
    </div>
  );
}
