import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageShell } from "@/components/layout/page-shell";
import { hop, PRIORITY_LABEL, priorityBadgeClass, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, type TaskStatus } from "@/lib/print-stages";
import { daysUntil, dueLabel, dueToneClass } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

type Task = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null;
  project?: { id?: string; name?: string; title?: string } | null;
  assignee?: { id?: string; fullName?: string } | null;
  department?: string | null;
};

type AttendanceRecord = { checkInAt: string; checkOutAt?: string | null; status?: string };
type LiveEmployee = { fullName?: string; status?: string };

const ATTENTION_LIMIT = 8;

function formatHomeDate(d = new Date()) {
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function dueTime(task: Task) {
  return task.dueDate ? new Date(task.dueDate).getTime() : Infinity;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [userName, setUserName] = useState("there");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [checkedIn, setCheckedIn] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [online, setOnline] = useState(0);
  const [onBreak, setOnBreak] = useState(0);
  const [whoIn, setWhoIn] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyAttendance = useCallback((attendanceBody: any) => {
    if (!attendanceBody?.success) return;
    const records = (attendanceBody.data?.records ?? []) as AttendanceRecord[];
    const openSession = records.find((r) => !r.checkOutAt && r.status !== "ABSENT");
    setCheckedIn(Boolean(openSession));
    const live = attendanceBody.data?.liveStatus;
    if (live) {
      setOnline(Number(live.online ?? 0));
      setOnBreak(Number(live.onBreak ?? 0));
      const names = ((live.employees ?? []) as LiveEmployee[])
        .filter((e) => e.status === "PRESENT" || e.status === "LATE" || e.status === "ON_BREAK")
        .map((e) => String(e.fullName ?? "").split(" ")[0])
        .filter(Boolean)
        .slice(0, 6);
      setWhoIn(names);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, tasksRes, attendanceRes] = await Promise.all([
        apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/attendance", { credentials: "include", cache: "no-store" }),
      ]);
      const [meBody, tasksBody, attendanceBody] = await Promise.all([
        meRes.json(),
        tasksRes.json(),
        attendanceRes.json(),
      ]);
      if (!tasksBody?.success) {
        setError(tasksBody?.message ?? "Unable to load your tasks");
        return;
      }
      if (meBody?.success) {
        setUserName(String(meBody.data.fullName ?? "there").split(" ")[0] || "there");
      }
      setTasks(tasksBody.data as Task[]);
      applyAttendance(attendanceBody);
    } catch {
      setError("Network error while loading the dashboard");
    } finally {
      setLoading(false);
    }
  }, [applyAttendance]);

  useEffect(() => {
    void load();
  }, [load]);

  async function checkIn() {
    setCheckingIn(true);
    try {
      const response = await apiFetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "CHECK_IN" }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) {
        toast.error(body?.message ?? "Unable to check in");
        return;
      }
      toast.success("Checked in");
      const refreshed = await apiFetch("/api/attendance", { credentials: "include", cache: "no-store" });
      applyAttendance(await refreshed.json());
    } catch {
      toast.error("Network error while checking in");
    } finally {
      setCheckingIn(false);
    }
  }

  const openTasks = useMemo(() => tasks.filter((t) => t.status !== "DONE"), [tasks]);
  const overdueCount = useMemo(
    () => openTasks.filter((t) => (daysUntil(t.dueDate) ?? 0) < 0).length,
    [openTasks],
  );
  const dueTodayCount = useMemo(
    () => openTasks.filter((t) => daysUntil(t.dueDate) === 0).length,
    [openTasks],
  );
  const attention = useMemo(
    () =>
      openTasks
        .filter((t) => {
          const state = dueLabel(t.dueDate).state;
          return state === "overdue" || state === "today" || state === "soon";
        })
        .sort((a, b) => dueTime(a) - dueTime(b)),
    [openTasks],
  );
  const attentionShown = attention.slice(0, ATTENTION_LIMIT);

  const onlineHint = whoIn.length
    ? `${whoIn.join(", ")}${online > whoIn.length ? "…" : ""}`
    : online > 0
      ? `${online} ${online === 1 ? "person" : "people"}`
      : "Nobody yet";

  if (loading) {
    return (
      <PageShell className="!space-y-5">
        <div aria-busy="true" aria-label="Loading dashboard" className="space-y-5">
          <Skeleton className="h-[116px] rounded-xl" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-[104px] rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[360px] rounded-xl" />
        </div>
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell className="!space-y-5">
        <section className={cn(hop.surface, "flex flex-col items-center gap-3 px-4 py-14 text-center")} role="alert">
          <div>
            <p className="text-sm font-semibold text-hop-ink">Couldn’t load the dashboard</p>
            <p className={cn(hop.text.muted, "mt-1")}>{error}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void load()}>
            Retry
          </Button>
        </section>
      </PageShell>
    );
  }

  return (
    <PageShell className="!space-y-5">
      <section className={cn(hop.surface, "flex flex-col gap-4 p-5 lg:flex-row lg:items-end lg:justify-between lg:p-6")}>
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm text-hop-slate">{formatHomeDate()}</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-hop-ink sm:text-4xl">
            {getGreeting()}, {userName}
          </h1>
          <p className="text-sm text-hop-slate">
            {checkedIn ? "You’re checked in." : "You’re checked out."}
          </p>
        </div>
        {checkedIn ? (
          <Button size="lg" className="shrink-0" onClick={() => navigate("/tasks")}>
            Open tasks
          </Button>
        ) : (
          <Button size="lg" className="shrink-0" disabled={checkingIn} onClick={() => void checkIn()}>
            {checkingIn ? "Checking in…" : "Check in"}
          </Button>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Link
          to="/tasks?due=overdue"
          className={cn(
            hop.surface,
            "p-4 text-left transition hover:border-hop-forest/30",
            overdueCount > 0 && "border-hop-press/40 bg-hop-press/5",
          )}
        >
          <p className="text-xs font-medium text-hop-slate">Overdue</p>
          <p
            className={cn(
              "mt-2 font-display text-3xl font-bold tabular-nums",
              overdueCount > 0 ? "text-[#9a4a12]" : "text-hop-ink",
            )}
          >
            {overdueCount}
          </p>
        </Link>
        <Link to="/tasks?due=today" className={cn(hop.surface, "p-4 text-left transition hover:border-hop-forest/30")}>
          <p className="text-xs font-medium text-hop-slate">Due today</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-hop-ink">{dueTodayCount}</p>
        </Link>
        <Link to="/attendance" className={cn(hop.surface, "hidden p-4 text-left transition hover:border-hop-forest/30 lg:block")}>
          <p className="text-xs font-medium text-hop-slate">Online</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-hop-ink">{online}</p>
          <p className="mt-1 truncate text-xs text-hop-slate">
            {onlineHint}
            {onBreak > 0 ? ` · ${onBreak} on break` : ""}
          </p>
        </Link>
      </div>

      <section className={cn(hop.surface, "overflow-hidden")}>
        <div className="flex items-center justify-between gap-2 border-b border-hop-ink/10 px-4 py-3.5">
          <div>
            <h2 className={hop.text.sectionTitle}>Needs attention</h2>
            <p className="mt-0.5 text-xs text-hop-slate">
              {attention.length} open {attention.length === 1 ? "task" : "tasks"} overdue or due within 3 days
            </p>
          </div>
          <Link
            to="/tasks"
            className="inline-flex items-center gap-0.5 text-sm font-medium text-hop-forest hover:underline max-lg:min-h-10"
          >
            All tasks <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {attentionShown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-hop-slate">
            Nothing overdue or due soon. You’re all caught up.
          </p>
        ) : (
          <ul>
            {attentionShown.map((task) => {
              const due = dueLabel(task.dueDate);
              const project = task.project?.name || task.project?.title;
              const owner = task.assignee?.fullName?.split(" ")[0];
              return (
                <li key={task.id} className="border-b border-hop-ink/10 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-hop-paper",
                      due.state === "overdue" && "bg-hop-press/[0.04]",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-hop-ink">{task.title}</p>
                        <span className={priorityBadgeClass(task.priority)}>
                          {PRIORITY_LABEL[task.priority] ?? task.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-hop-slate">
                        <span className={cn("font-medium", dueToneClass(due.state))}>{due.text}</span>
                        {[PRINT_STAGE_LABEL[task.status], project, owner]
                          .filter(Boolean)
                          .map((part) => ` · ${part}`)
                          .join("")}
                      </p>
                    </div>
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-hop-slate" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {attention.length > ATTENTION_LIMIT ? (
          <div className="border-t border-hop-ink/10 px-4 py-3">
            <Link to="/tasks" className="text-sm font-medium text-hop-forest hover:underline">
              +{attention.length - ATTENTION_LIMIT} more in All tasks
            </Link>
          </div>
        ) : null}
      </section>
    </PageShell>
  );
}
