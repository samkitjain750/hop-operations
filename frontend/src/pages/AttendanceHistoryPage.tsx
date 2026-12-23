import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import { AttendanceTable, type AttendanceTableRow } from "@/components/attendance/attendance-table";
import { EmptyRows, ErrorState, LoadingState } from "@/components/shared/page-states";
import { Label } from "@/components/ui/label";
import { ATTENDANCE_STATUS_LABEL } from "@/lib/attendance/calendar";
import { hop } from "@/lib/design-tokens";

type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT" | "HOLIDAY" | "ON_BREAK";
type AttendanceRecord = AttendanceTableRow & { status: AttendanceStatus };
type AttendanceResponse = {
  success: boolean;
  data?: {
    records: AttendanceRecord[];
    pagination?: { page: number; totalPages: number };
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

function monthKey(value: Date) {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function monthLabelOf(key: string, style: "long" | "short") {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleString(undefined, { month: style, year: "numeric" });
}

export default function AttendanceHistoryPage() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string>(""); // yyyy-mm
  const [status, setStatus] = useState<AttendanceStatus | "ALL">("ALL");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const allRows: AttendanceRecord[] = [];
      let page = 1;
      let totalPages = 1;
      do {
        const res = await apiFetch(`/api/attendance?allHistory=1&limit=100&page=${page}`, {
          credentials: "include",
          cache: "no-store",
        });
        const json = await safeJson<AttendanceResponse>(res);
        if (!json || !res.ok || !json.success || !json.data) {
          setError(json?.message ?? `Unable to load attendance history (${res.status})`);
          return;
        }
        allRows.push(...(json.data.records ?? []));
        totalPages = json.data.pagination?.totalPages ?? 1;
        page += 1;
      } while (page <= totalPages);
      setRecords(allRows);
    } catch {
      setError("Network error while loading history");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!records.length || month) return;
    const newest = records
      .map((r) => new Date(r.checkInAt))
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (newest) setMonth(monthKey(newest));
  }, [records, month]);

  const months = useMemo(() => {
    const keys = new Set<string>();
    for (const r of records) {
      const d = new Date(r.checkInAt);
      if (Number.isFinite(d.getTime())) keys.add(monthKey(d));
    }
    const list = [...keys].sort((a, b) => b.localeCompare(a));
    return list.length ? list : [monthKey(new Date())];
  }, [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (status !== "ALL" && r.status !== status) return false;
      if (!month) return true;
      return monthKey(new Date(r.checkInAt)) === month;
    });
  }, [records, month, status]);

  const description = `${month ? monthLabelOf(month, "long") : "All months"} · ${
    status === "ALL" ? "All statuses" : ATTENDANCE_STATUS_LABEL[status]
  }`;

  return (
    <PageShell width="default" className="space-y-4">
      <PageHeader
        title="Attendance history"
        description="Every check-in, break and check-out, by month."
        back={
          <Link
            to="/attendance"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-hop-slate transition-colors hover:bg-hop-paper hover:text-hop-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Attendance
          </Link>
        }
      />

      <SurfaceCard
        title="Records"
        description={`${description} · ${filteredRecords.length} ${filteredRecords.length === 1 ? "record" : "records"}`}
        padding={false}
      >
        <div className="flex flex-wrap items-center gap-4 border-b border-hop-ink/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Label htmlFor="history-month" className={hop.text.label}>
              Month
            </Label>
            <select
              id="history-month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={`${hop.select} w-[10.5rem]`}
            >
              {months.map((key) => (
                <option key={key} value={key}>
                  {monthLabelOf(key, "short")}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Label htmlFor="history-status" className={hop.text.label}>
              Status
            </Label>
            <select
              id="history-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as AttendanceStatus | "ALL")}
              className={`${hop.select} w-[9.5rem]`}
            >
              <option value="ALL">All</option>
              <option value="PRESENT">Present</option>
              <option value="LATE">Late</option>
              <option value="ON_BREAK">On break</option>
              <option value="ABSENT">Absent</option>
              <option value="HOLIDAY">Holiday</option>
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading attendance history…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : filteredRecords.length === 0 ? (
          <EmptyRows message="No attendance records for this selection." />
        ) : (
          <AttendanceTable records={filteredRecords} />
        )}
      </SurfaceCard>
    </PageShell>
  );
}
