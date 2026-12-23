import { Bell, CalendarClock } from "lucide-react";
import { formatDateTimeWeekday } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export function ChatMessageReminderCard({
  metadata,
  mine,
}: {
  metadata: Record<string, unknown>;
  mine: boolean;
}) {
  const title = typeof metadata.title === "string" ? metadata.title : "Reminder";
  const note = typeof metadata.note === "string" ? metadata.note : null;
  const remindAt = typeof metadata.remindAt === "string" ? formatDateTimeWeekday(metadata.remindAt) : null;

  return (
    <div
      className={cn(
        "w-full rounded-xl border px-3 py-3",
        mine ? "border-white/20 bg-white/10" : "border-hop-ink/10 bg-hop-paper",
      )}
    >
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-hop-press/15 text-[#9a4a12]">
          <Bell className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className={cn("text-sm font-semibold", mine ? "text-white" : "text-hop-ink")}>{title}</p>
          {remindAt ? (
            <p className={cn("mt-1 flex items-center gap-1.5 text-xs", mine ? "text-white/75" : "text-hop-slate")}>
              <CalendarClock className="h-3.5 w-3.5" />
              {remindAt}
            </p>
          ) : null}
          {note ? <p className={cn("mt-2 text-xs", mine ? "text-white/75" : "text-hop-slate")}>{note}</p> : null}
        </div>
      </div>
    </div>
  );
}
