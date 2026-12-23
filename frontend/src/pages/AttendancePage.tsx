
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "@/lib/api";
import { AttendanceHeatmap } from "@/components/attendance/attendance-heatmap";
import { LiveTeamStrip } from "@/components/dashboard/live-team-strip";
import { LogIn, LogOut, MoreHorizontal, PauseCircle, PlayCircle, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import { AttendanceTable } from "@/components/attendance/attendance-table";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { EmptyRows, ErrorState, LoadingState } from "@/components/shared/page-states";
import {
  attendanceStatusLabel,
  computeMonthAttendanceStats,
  effectiveSessionEnd,
  formatBreakMinutes,
  localTodayKey,
  type MonthAttendanceStats,
} from "@/lib/attendance/calendar";
import { hop, statusBadgeClass } from "@/lib/design-tokens";
import { formatTime } from "@/lib/datetime";

type AttendanceAction = "CHECK_IN" | "CHECK_OUT" | "START_BREAK" | "END_BREAK" | "MARK_ABSENT";
type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT" | "HOLIDAY" | "ON_BREAK";

type AttendanceRecord = {
  id: string;
  checkInAt: string;
  checkOutAt: string | null;
  totalMinutes: number | null;
  breakMinutes?: number;
  totalHours: number;
  status: AttendanceStatus;
  employee: {
    user: {
      fullName: string;
    };
  };
};

type LiveStatus = {
  online: number;
  onBreak: number;
  offline: number;
  employees: Array<{ id: string; fullName: string; status: string; workDurationMinutes?: number }>;
};

type AttendanceResponse = {
  success: boolean;
  data?: {
    summary: {
      totalHoursThisMonth: number;
      presentToday: number;
      avgWorkHours: number;
      breakHours?: number;
      overtimeHours?: number;
      monthStats?: {
        workdaysDue: number;
        attended: number;
        absent: number;
        missed: number;
        late: number;
        present: number;
        rate: number;
      };
    };
    records: AttendanceRecord[];
    calendar?: Array<{ day: string; status: string }>;
    liveStatus?: LiveStatus;
  };
  message?: string;
};

async function safeJson<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return null;
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export default function AttendancePage() {
  const [role, setRole] = useState<"ADMIN" | "EMPLOYEE">("EMPLOYEE");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(new Date());
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAbsent, setConfirmAbsent] = useState(false);
  const [summary, setSummary] = useState<{
    totalHoursThisMonth: number;
    presentToday: number;
    avgWorkHours: number;
    monthStats: MonthAttendanceStats | null;
  }>({ totalHoursThisMonth: 0, presentToday: 0, avgWorkHours: 0, monthStats: null });
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [calendar, setCalendar] = useState<Array<{ day: string; status: string }>>([]);
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);

  const todayKey = localTodayKey();
  const openSession = useMemo(
    () => records.find((record) => !record.checkOutAt && record.status !== "ABSENT") ?? null,
    [records],
  );
  const calendarToday = useMemo(
    () => records.find((record) => record.checkInAt.slice(0, 10) === todayKey) ?? null,
    [records, todayKey],
  );
  // Prefer an open overnight session so 11pm→3am still shows as checked in after midnight.
  const todayRecord = openSession ?? calendarToday;
  const isAbsentToday = calendarToday?.status === "ABSENT";
  const hasTodayAttendance = Boolean(calendarToday) || Boolean(openSession);
  const isCheckedIn = Boolean(openSession);
  const isOnBreak = openSession?.status === "ON_BREAK";
  const todayStatus = todayRecord?.status ?? "NOT_CHECKED_IN";

  const workingMinutesLive = useMemo(() => {
    if (!todayRecord?.checkInAt) return 0;
    if (todayRecord.checkOutAt) return todayRecord.totalMinutes ?? 0;
    const end = effectiveSessionEnd(todayRecord.checkInAt, todayRecord.checkOutAt, clock);
    const start = new Date(todayRecord.checkInAt).getTime();
    return Math.max(0, Math.round((end.getTime() - start) / 60000) - (todayRecord.breakMinutes ?? 0));
  }, [todayRecord, clock]);

  /** Month-to-date: attended workdays / all Mon–Sat days so far (Sundays excluded). */
  const monthAttendance = useMemo(() => {
    if (summary.monthStats) return summary.monthStats;
    const byDay = new Map(calendar.map((c) => [c.day, c.status]));
    return computeMonthAttendanceStats(byDay, new Date());
  }, [calendar, summary.monthStats]);

  const loadAttendance = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ allHistory: "1", limit: "10" });
      const response = await apiFetch(`/api/attendance?${params}`, { credentials: "include", cache: "no-store" });
      const result = await safeJson<AttendanceResponse>(response);
      if (!result) {
        setError(`Unable to load attendance (${response.status})`);
        return;
      }
      if (!response.ok || !result.success || !result.data) {
        setError(result.message ?? "Unable to load attendance");
        return;
      }
      setSummary({
        totalHoursThisMonth: result.data.summary.totalHoursThisMonth,
        presentToday: result.data.summary.presentToday,
        avgWorkHours: result.data.summary.avgWorkHours,
        monthStats: result.data.summary.monthStats ?? null,
      });
      setRecords(result.data.records);
      setCalendar(result.data.calendar ?? []);
      setLiveStatus(result.data.liveStatus ?? null);
    } catch {
      setError("Network error while loading attendance");
    } finally {
      setLoaded(true);
    }
  }, []);

  const ACTION_DONE: Record<AttendanceAction, string> = {
    CHECK_IN: "Checked in",
    CHECK_OUT: "Checked out",
    START_BREAK: "Break started",
    END_BREAK: "Break ended",
    MARK_ABSENT: "Marked absent for today",
  };

  async function markAttendance(action: AttendanceAction) {
    setBusy(true);
    try {
      const response = await apiFetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action }),
      });
      const result = await safeJson<AttendanceResponse>(response);
      if (!result) {
        toast.error(`Unable to update attendance (${response.status})`);
        return;
      }
      if (!response.ok || !result.success) {
        toast.error(result.message ?? "Unable to update attendance");
        return;
      }
      toast.success(ACTION_DONE[action]);
      await loadAttendance();
    } catch {
      toast.error("Network error while updating attendance");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setMounted(true);
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" })
      .then((res) => res.json())
      .then((meBody) => {
        if (meBody?.success) setRole(meBody.data.role);
      })
      .catch(() => undefined)
      .finally(() => {
        void loadAttendance();
      });
  }, [loadAttendance]);

  const attendanceHint =
    monthAttendance.workdaysDue === 0
      ? "No workdays yet this month"
      : `${monthAttendance.attended}/${monthAttendance.workdaysDue} workdays so far${
          monthAttendance.missed > 0 ? ` · ${monthAttendance.missed} missed` : ""
        }${monthAttendance.late > 0 ? ` · ${monthAttendance.late} late` : ""}`;

  const statusText = attendanceStatusLabel(todayStatus);
  const todayMetrics = [
    { label: "Check in", value: formatTime(todayRecord?.checkInAt) || "—" },
    { label: "Check out", value: formatTime(todayRecord?.checkOutAt) || "—" },
    { label: "Working", value: `${Number((workingMinutesLive / 60).toFixed(2))}h` },
    { label: "Break", value: formatBreakMinutes(todayRecord?.breakMinutes) },
  ];

  const clockBlock = (
    <div className="rounded-xl border border-hop-ink/10 bg-hop-white px-4 py-2.5 text-right max-lg:border-0 max-lg:bg-transparent max-lg:p-0">
      <p className="text-lg font-semibold tabular-nums tracking-tight text-hop-ink">
        {mounted ? formatTime(clock, true) : "--:--:--"}
      </p>
      <p className="text-xs text-hop-slate">
        {mounted ? clock.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : ""}
      </p>
    </div>
  );

  if (!loaded) {
    return (
      <PageShell width="default">
        <PageHeader title="Attendance" action={clockBlock} />
        <LoadingState label="Loading attendance…" />
      </PageShell>
    );
  }

  if (error && records.length === 0 && calendar.length === 0) {
    return (
      <PageShell width="default">
        <PageHeader title="Attendance" action={clockBlock} />
        <ErrorState message={error} onRetry={() => void loadAttendance()} />
      </PageShell>
    );
  }

  return (
    <PageShell width="default" className="space-y-4">
      <PageHeader title="Attendance" action={clockBlock} />

      {/* Today: status, times and actions in one panel */}
      <SurfaceCard
        title="Today"
        action={
          <Badge
            variant="outline"
            className={cn("text-xs font-medium", todayRecord ? statusBadgeClass(todayRecord.status) : "border-hop-ink/15 text-hop-slate")}
          >
            {statusText}
          </Badge>
        }
        padding={false}
      >
        <div className="grid grid-cols-2 divide-x divide-hop-ink/10 border-b border-hop-ink/10 sm:grid-cols-4">
          {todayMetrics.map((metric) => (
            <div key={metric.label} className="px-3 py-2.5 sm:px-4">
              <p className={hop.text.label}>{metric.label}</p>
              <p className="mt-0.5 truncate text-sm font-medium tabular-nums text-hop-ink">{metric.value}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 p-3 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5">
          <Button size="sm" className="h-8 gap-1.5" onClick={() => void markAttendance("CHECK_IN")} disabled={busy || isCheckedIn || isAbsentToday}>
            <LogIn className="h-3.5 w-3.5" />
            Check in
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => void markAttendance("CHECK_OUT")} disabled={busy || !isCheckedIn}>
            <LogOut className="h-3.5 w-3.5" />
            Check out
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => void markAttendance("START_BREAK")} disabled={busy || !isCheckedIn || isOnBreak}>
            <PauseCircle className="h-3.5 w-3.5" />
            Start break
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => void markAttendance("END_BREAK")} disabled={busy || !isCheckedIn || !isOnBreak}>
            <PlayCircle className="h-3.5 w-3.5" />
            End break
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-hop-slate max-lg:col-span-2" aria-label="More attendance actions">
                  <MoreHorizontal className="h-4 w-4" />
                  More
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                variant="destructive"
                disabled={busy || hasTodayAttendance}
                onClick={() => setConfirmAbsent(true)}
              >
                <UserX />
                Mark absent today
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </SurfaceCard>

      <ConfirmDeleteDialog
        open={confirmAbsent}
        onOpenChange={setConfirmAbsent}
        title="Mark yourself absent today?"
        description="This records today as absent. You will not be able to check in afterwards."
        confirmLabel="Mark absent"
        onConfirm={async () => {
          setConfirmAbsent(false);
          await markAttendance("MARK_ABSENT");
        }}
      />

      {/* This month: totals plus calendar, with live team for admins */}
      <div className={cn("grid gap-3", role === "ADMIN" && liveStatus ? "lg:grid-cols-2" : "")}>
        <SurfaceCard title="This month" padding={false}>
          <div className="grid grid-cols-2 divide-x divide-hop-ink/10 border-b border-hop-ink/10">
            <div className="px-4 py-2.5">
              <p className={hop.text.label}>Hours worked</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-hop-ink">{summary.totalHoursThisMonth}h</p>
            </div>
            <div className="px-4 py-2.5">
              <p className={hop.text.label}>Attendance</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-hop-ink">{monthAttendance.rate}%</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-hop-slate">{attendanceHint}</p>
            </div>
          </div>
          <div className="p-4">
            <AttendanceHeatmap calendar={calendar} />
          </div>
        </SurfaceCard>

        {role === "ADMIN" && liveStatus ? (
          <SurfaceCard title="Live team" description={`${liveStatus.online} online · ${liveStatus.onBreak} on break`} padding>
            <LiveTeamStrip employees={liveStatus.employees} counts={liveStatus} />
          </SurfaceCard>
        ) : null}
      </div>

      {/* Recent history */}
      <SurfaceCard
        title="Recent attendance"
        padding={false}
        action={
          <Link
            to="/attendance/history"
            className="inline-flex h-8 max-lg:h-10 items-center rounded-md border border-hop-ink/15 bg-hop-white px-3 text-xs font-medium text-hop-ink transition-colors hover:bg-hop-paper"
          >
            View all history
          </Link>
        }
      >
        {records.length === 0 ? <EmptyRows message="No attendance records yet." /> : <AttendanceTable records={records} />}
      </SurfaceCard>

      {error ? <p role="alert" className="text-sm text-rose-800">{error}</p> : null}
    </PageShell>
  );
}
