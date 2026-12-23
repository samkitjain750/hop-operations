import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import {
  axisTick,
  ChartEmpty,
  chartColors,
  compactInr,
  tooltipStyle,
} from "@/components/dashboard/chart-theme";
import { buildMonthlyFinanceSeries, type FinanceEntry } from "@/lib/finance-series";
import { formatInr } from "@/lib/format-inr";
import { PRINT_STAGE_LABEL, PRINT_STAGE_ORDER, type TaskStatus } from "@/lib/print-stages";

type TaskRow = { status: string };
type FinanceRow = { type: string; amount: number; happenedAt?: string };
type AttendancePayload = {
  analytics?: {
    monthlyHours?: Array<{ month: string; hours: number }>;
    weeklyAttendance?: Array<{ date: string; hours: number }>;
  };
};

const STATUS_COLORS: Record<TaskStatus, string> = {
  TODO: "#C9CFCB",
  IN_PROGRESS: chartColors.forest,
  REVIEW: chartColors.mint,
  DONE: "#2F7D69",
};

export default function ReportsPage() {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [finance, setFinance] = useState<FinanceRow[]>([]);
  const [attendance, setAttendance] = useState<AttendancePayload>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [tasksBody, financeBody, attendanceBody] = await Promise.all([
        apiFetch("/api/tasks", { credentials: "include" }).then((r) => r.json()),
        apiFetch("/api/finance?summary=1", { credentials: "include" }).then((r) => r.json()),
        apiFetch("/api/attendance", { credentials: "include" }).then((r) => r.json()),
      ]);
      if (!tasksBody?.success && !financeBody?.success && !attendanceBody?.success) {
        setError(tasksBody?.message ?? "Unable to load reports");
        return;
      }
      if (tasksBody?.success) setTasks(tasksBody.data as TaskRow[]);
      if (financeBody?.success) {
        const payload = financeBody.data as { entries?: FinanceRow[] } | FinanceRow[];
        setFinance(Array.isArray(payload) ? payload : (payload.entries ?? []));
      }
      if (attendanceBody?.success) setAttendance(attendanceBody.data as AttendancePayload);
    } catch {
      setError("Network error while loading reports");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const taskStatusData = useMemo(() => {
    const counts: Record<TaskStatus, number> = { TODO: 0, IN_PROGRESS: 0, REVIEW: 0, DONE: 0 };
    for (const task of tasks) {
      if (task.status in counts) counts[task.status as TaskStatus] += 1;
    }
    return PRINT_STAGE_ORDER.map((status) => ({
      status,
      name: PRINT_STAGE_LABEL[status],
      value: counts[status],
    }));
  }, [tasks]);

  const financeByType = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const row of finance) {
      const amount = Number(row.amount) || 0;
      if (row.type === "INCOME") income += amount;
      else expense += amount;
    }
    return [
      { name: "Income", value: income, fill: chartColors.forest },
      { name: "Expense", value: expense, fill: chartColors.mint },
    ];
  }, [finance]);

  const monthlyHours = attendance.analytics?.monthlyHours ?? [];
  const weeklyHours = attendance.analytics?.weeklyAttendance ?? [];
  const revenueSeries = useMemo(
    () =>
      buildMonthlyFinanceSeries(
        finance.map((f) => ({
          type: f.type,
          amount: Number(f.amount),
          happenedAt: typeof f.happenedAt === "string" ? f.happenedAt : new Date().toISOString(),
        })) as FinanceEntry[],
      ),
    [finance],
  );

  const hasTasks = taskStatusData.some((d) => d.value > 0);
  const hasFinance = financeByType.some((d) => d.value > 0);
  const hasMonthlyHours = monthlyHours.some((d) => d.hours > 0);
  const hasWeeklyHours = weeklyHours.some((d) => d.hours > 0);

  if (loading) {
    return (
      <PageShell width="wide">
        <PageHeader title="Reports" description="Task status, finance and attendance at a glance." />
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading reports">
          <Skeleton className="h-[340px] rounded-xl" />
          <Skeleton className="h-[340px] rounded-xl" />
          <Skeleton className="h-[360px] rounded-xl lg:col-span-2" />
        </div>
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell width="wide">
        <PageHeader title="Reports" description="Task status, finance and attendance at a glance." />
        <div className="hop-ticket flex flex-col items-center gap-3 px-4 py-12 text-center" role="alert">
          <div>
            <p className="text-sm font-semibold text-hop-ink">Couldn’t load reports</p>
            <p className="mt-1 text-sm text-hop-slate">{error}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell width="wide">
      <PageHeader title="Reports" description="Task status, finance and attendance at a glance." />

      <div className="grid gap-4 lg:grid-cols-2">
        <SurfaceCard title="Task status distribution">
          <div className={hasTasks ? "h-[280px]" : "h-28"}>
            {hasTasks ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={taskStatusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    stroke="#FFFFFF"
                    label={({ value, x, y, textAnchor }) =>
                      Number(value) > 0 ? (
                        <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="central" fill={chartColors.ink} fontSize={12}>
                          {String(value)}
                        </text>
                      ) : null
                    }
                  >
                    {taskStatusData.map((d) => (
                      <Cell key={d.status} fill={STATUS_COLORS[d.status]} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                  <Legend
                    iconType="circle"
                    formatter={(value) => <span style={{ color: chartColors.slate, fontSize: 12 }}>{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No tasks yet. Create a task to see how work is distributed." />
            )}
          </div>
        </SurfaceCard>

        <SurfaceCard title="Finance by type">
          <div className={hasFinance ? "h-[280px]" : "h-28"}>
            {hasFinance ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financeByType}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={compactInr} />
                  <Tooltip {...tooltipStyle} formatter={(value) => formatInr(Number(value))} />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {financeByType.map((d) => (
                      <Cell key={d.name} fill={d.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No finance entries yet." />
            )}
          </div>
        </SurfaceCard>

        <SurfaceCard title="Monthly attendance hours" className="lg:col-span-2">
          <div className={hasMonthlyHours ? "h-[300px]" : "h-28"}>
            {hasMonthlyHours ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyHours}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} formatter={(value) => [`${value} h`, "Hours"]} />
                  <Area
                    type="monotone"
                    dataKey="hours"
                    stroke={chartColors.forest}
                    strokeWidth={2}
                    fill={chartColors.mint}
                    fillOpacity={0.4}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No attendance hours recorded yet." />
            )}
          </div>
        </SurfaceCard>

        <div className="lg:col-span-2">
          <RevenueChart data={revenueSeries} />
        </div>

        <SurfaceCard title="Weekly hours trend" className="lg:col-span-2">
          <div className={hasWeeklyHours ? "h-[260px]" : "h-28"}>
            {hasWeeklyHours ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyHours}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} formatter={(value) => [`${value} h`, "Hours"]} />
                  <Bar dataKey="hours" fill={chartColors.forest} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No hours logged this week." />
            )}
          </div>
        </SurfaceCard>
      </div>
    </PageShell>
  );
}
