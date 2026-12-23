import { resolveCalendarDayStatus } from "@/lib/attendance/calendar";
import { cn } from "@/lib/utils";

type CalendarDay = { day: string; status: string };

const statusStyles: Record<string, string> = {
  PRESENT: "bg-hop-forest text-white",
  LATE: "border border-hop-press/40 bg-hop-press/15 text-[#9a4a12]",
  ON_BREAK: "bg-hop-mint text-hop-forest",
  ABSENT: "border border-rose-700/30 bg-rose-100 text-rose-900",
  HOLIDAY: "border border-hop-ink/10 bg-hop-paper text-hop-slate",
};

const statusLabel: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ON_BREAK: "On break",
  ABSENT: "Absent",
  HOLIDAY: "Holiday",
};

const legendSwatch: Record<string, string> = {
  PRESENT: "bg-hop-forest",
  LATE: "border border-hop-press/40 bg-hop-press/15",
  ON_BREAK: "bg-hop-mint",
  ABSENT: "border border-rose-700/30 bg-rose-100",
  HOLIDAY: "border border-hop-ink/10 bg-hop-paper",
};

function localDayKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDayLabel(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function AttendanceHeatmap({ calendar }: { calendar: CalendarDay[] }) {
  const byDay = new Map(calendar.map((c) => [c.day, c.status]));
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();
  const todayKey = localDayKey(year, month, now.getDate());
  const monthLabel = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const cells: Array<{ day: number; key: string; status?: string }> = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: 0, key: `pad-${i}` });
  for (let d = 1; d <= daysInMonth; d++) {
    const key = localDayKey(year, month, d);
    cells.push({ day: d, key, status: resolveCalendarDayStatus(key, year, month, d, byDay) });
  }

  const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <div className="flex w-full flex-col gap-3">
      <p className="text-xs font-medium text-hop-slate">{monthLabel}</p>

      <div className="w-full">
        <div className="mb-1.5 grid grid-cols-7 gap-1 sm:gap-1.5">
          {weekDays.map((label) => (
            <div
              key={label}
              className="flex items-center justify-center py-1 text-center text-xs font-medium text-hop-slate"
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell) => {
            if (cell.day === 0) {
              return <div key={cell.key} className="aspect-square w-full" aria-hidden />;
            }

            const isToday = cell.key === todayKey;
            const isFuture = cell.key > todayKey;
            const isSundayHoliday = cell.status === "HOLIDAY" && new Date(year, month, cell.day).getDay() === 0;
            const tooltip = cell.status
              ? `${formatDayLabel(cell.key)} — ${statusLabel[cell.status] ?? cell.status}${isSundayHoliday ? " (optional work day)" : ""}`
              : isFuture
                ? `${formatDayLabel(cell.key)} — upcoming`
                : `${formatDayLabel(cell.key)} — no record`;

            return (
              <div
                key={cell.key}
                title={tooltip}
                aria-label={tooltip}
                className={cn(
                  "flex aspect-square w-full items-center justify-center rounded-md text-xs font-semibold tabular-nums transition-colors sm:rounded-lg sm:text-xs",
                  cell.status
                    ? statusStyles[cell.status] ?? "bg-hop-slate text-white"
                    : isFuture
                      ? "border border-dashed border-hop-ink/15 bg-transparent text-hop-slate"
                      : "border border-hop-ink/10 bg-hop-white text-hop-slate",
                  isToday && "ring-2 ring-hop-forest ring-offset-1 ring-offset-hop-white",
                )}
              >
                {cell.day}
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-hop-slate">Sundays are holidays by default — check in on Sunday to log work.</p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-hop-ink/10 pt-3 sm:grid-cols-3 md:grid-cols-5">
        {Object.entries(legendSwatch).map(([status, swatch]) => (
          <span key={status} className="flex items-center gap-2 text-xs text-hop-slate">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", swatch)} />
            <span className="truncate">{statusLabel[status]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
