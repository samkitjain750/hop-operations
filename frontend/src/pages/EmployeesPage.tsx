import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import { EmployeeDetailDrawer } from "@/components/employees/employee-detail-drawer";
import { EmptyRows, ErrorState, LoadingState } from "@/components/shared/page-states";
import { hop, statusBadgeClass } from "@/lib/design-tokens";
import { formatDate } from "@/lib/datetime";
import { LEAVE_STATUS_LABEL } from "@/lib/attendance/leave";
import { initials } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

type UserRow = {
  id: string;
  fullName: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  isActive: boolean;
  employee?: { department: string | null; designation: string | null; phone: string | null } | null;
};

type TaskRow = {
  id: string;
  title: string;
  status: string;
  assignee?: { id?: string; fullName?: string | null } | null;
};

type LeaveRow = {
  id: string;
  userId: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  user: { fullName: string; email: string };
};

export default function EmployeesPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [hrTab, setHrTab] = useState("directory");
  const [search, setSearch] = useState("");
  const [leaveForm, setLeaveForm] = useState({ userId: "", from: "", to: "", reason: "" });

  const loadUsers = useCallback(async () => {
    setLoadError(null);
    try {
      const [empRes, tasksRes] = await Promise.all([
        apiFetch("/api/employees", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
      ]);
      const empBody = await empRes.json();
      const tasksBody = await tasksRes.json();
      if (!empRes.ok || !empBody.success) {
        setLoadError(empBody.message ?? "Unable to load employees");
        return;
      }
      const rows = (
        empBody.data as Array<{ user: UserRow; department?: string | null; designation?: string | null; phone?: string | null }>
      ).map((row) => ({
        ...row.user,
        employee: {
          department: row.department ?? null,
          designation: row.designation ?? null,
          phone: row.phone ?? null,
        },
      }));
      setUsers(rows.filter((user) => user.role === "EMPLOYEE"));
      if (tasksBody.success) setTasks(tasksBody.data as TaskRow[]);
    } catch {
      setLoadError("Network error while loading employees");
    } finally {
      setLoaded(true);
    }
  }, []);

  const loadLeaves = useCallback(async () => {
    const res = await apiFetch("/api/leaves", { credentials: "include", cache: "no-store" });
    const body = await res.json();
    if (res.ok && body.success) setLeaves(body.data as LeaveRow[]);
  }, []);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((user) =>
      [user.fullName, user.email, user.employee?.designation, user.employee?.department]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [users, search]);

  /** Leaderboard ranking: most completed tasks first, completion rate breaks ties. */
  const performance = useMemo(
    () =>
      users
        .map((user) => {
          const assigned = tasks.filter((t) => t.assignee?.id === user.id);
          const done = assigned.filter((t) => t.status === "DONE").length;
          const inProgress = assigned.filter((t) => t.status === "IN_PROGRESS").length;
          return {
            id: user.id,
            name: user.fullName,
            done,
            inProgress,
            total: assigned.length,
            rate: assigned.length ? Math.round((done / assigned.length) * 100) : 0,
          };
        })
        .sort((a, b) => b.done - a.done || b.rate - a.rate || a.name.localeCompare(b.name)),
    [users, tasks],
  );

  async function submitLeave() {
    const user = users.find((u) => u.id === leaveForm.userId);
    if (!user || !leaveForm.from || !leaveForm.to) {
      toast.error("Select an employee and both dates");
      return;
    }
    const res = await apiFetch("/api/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        userId: user.id,
        fromDate: leaveForm.from,
        toDate: leaveForm.to,
        reason: leaveForm.reason || "Leave",
      }),
    });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast.error(body.message ?? "Could not submit leave");
      return;
    }
    toast.success("Leave request submitted");
    setLeaveForm({ userId: "", from: "", to: "", reason: "" });
    await loadLeaves();
  }

  async function reviewLeave(id: string, status: "APPROVED" | "REJECTED") {
    const res = await apiFetch("/api/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id, status }),
    });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast.error(body.message ?? "Could not update leave");
      return;
    }
    toast.success(status === "APPROVED" ? "Leave approved" : "Leave rejected");
    await loadLeaves();
  }

  useEffect(() => {
    void loadUsers();
    void loadLeaves();
  }, [loadUsers, loadLeaves]);

  const body = !loaded ? (
    <LoadingState label="Loading employees…" />
  ) : loadError ? (
    <ErrorState message={loadError} onRetry={() => void loadUsers()} />
  ) : null;

  return (
    <PageShell>
      <PageHeader title="Employees" description="Open an employee to see their details or block access." />

      {body ?? (
        <Tabs value={hrTab} onValueChange={setHrTab}>
          <TabsList>
            <TabsTrigger value="directory">Directory</TabsTrigger>
            <TabsTrigger value="performance">Performance</TabsTrigger>
            <TabsTrigger value="leave">Leave</TabsTrigger>
          </TabsList>

          <TabsContent value="directory">
            <SurfaceCard
              title="Directory"
              description={`${filteredUsers.length} of ${users.length} employees`}
              padding={false}
            >
              <div className="border-b border-hop-ink/10 px-4 py-3">
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name, email or role"
                    aria-label="Search employees"
                    className={cn(hop.input, "pl-9")}
                  />
                </div>
              </div>
              {filteredUsers.length === 0 ? (
                <EmptyRows message={users.length === 0 ? "No employees yet." : "No employees match your search."} />
              ) : (
                <ul className="divide-y divide-hop-ink/10">
                  {filteredUsers.map((user) => (
                    <li key={user.id}>
                      <button
                        type="button"
                        onClick={() => setDrawerUserId(user.id)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hop-paper focus-visible:bg-hop-paper focus-visible:outline-none"
                      >
                        <Avatar>
                          <AvatarFallback className="bg-hop-mint/40 text-hop-forest">{initials(user.fullName)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-hop-ink">{user.fullName}</p>
                          <p className="truncate text-xs text-hop-slate">
                            {user.employee?.designation ?? "Employee"} · {user.employee?.department ?? "General"} · {user.email}
                          </p>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 text-xs",
                            user.isActive
                              ? "border-hop-forest/30 bg-hop-mint/30 text-hop-forest"
                              : "border-rose-700/30 bg-rose-100 text-rose-900",
                          )}
                        >
                          {user.isActive ? "Active" : "Blocked"}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </TabsContent>

          <TabsContent value="performance">
            <SurfaceCard
              title="Performance"
              description="Ranked by completed tasks. Completion rate is completed out of assigned."
              padding={false}
            >
              {performance.length === 0 ? (
                <EmptyRows message="No employees yet." />
              ) : (
                <ol className="divide-y divide-hop-ink/10">
                  {performance.map((row, i) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setDrawerUserId(row.id)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hop-paper focus-visible:bg-hop-paper focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                            i === 0 ? "bg-hop-forest text-white" : "bg-hop-paper text-hop-slate",
                          )}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-hop-ink">{row.name}</p>
                          <p className="text-xs tabular-nums text-hop-slate">
                            {row.done} completed · {row.inProgress} in progress · {row.total} assigned
                          </p>
                          <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-hop-paper">
                            <div className="h-full rounded-full bg-hop-forest" style={{ width: `${row.rate}%` }} />
                          </div>
                        </div>
                        <span className="shrink-0 font-display text-lg font-bold tabular-nums text-hop-forest">{row.rate}%</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </SurfaceCard>
          </TabsContent>

          <TabsContent value="leave" className="space-y-4">
            <SurfaceCard title="Submit leave request">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="leave-employee" className={hop.text.label}>Employee</Label>
                  <select
                    id="leave-employee"
                    value={leaveForm.userId}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, userId: e.target.value }))}
                    className={cn(hop.select, "w-full")}
                  >
                    <option value="">Select employee</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="leave-from" className={hop.text.label}>From</Label>
                  <Input
                    id="leave-from"
                    type="date"
                    value={leaveForm.from}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, from: e.target.value }))}
                    className={hop.input}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="leave-to" className={hop.text.label}>To</Label>
                  <Input
                    id="leave-to"
                    type="date"
                    value={leaveForm.to}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, to: e.target.value }))}
                    className={hop.input}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="leave-reason" className={hop.text.label}>Reason</Label>
                  <Input
                    id="leave-reason"
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                    placeholder="Personal, sick leave…"
                    className={hop.input}
                  />
                </div>
                <Button className="sm:col-span-2" onClick={() => void submitLeave()}>
                  Submit leave request
                </Button>
              </div>
            </SurfaceCard>

            <SurfaceCard title="Leave requests" padding={false}>
              {leaves.length === 0 ? (
                <EmptyRows message="No leave requests yet." />
              ) : (
                <ul className="divide-y divide-hop-ink/10">
                  {leaves.map((leave) => (
                    <li key={leave.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-hop-ink">{leave.user.fullName}</p>
                        <p className="text-xs text-hop-slate">
                          {formatDate(leave.fromDate)} → {formatDate(leave.toDate)} · {leave.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={cn("text-xs", statusBadgeClass(leave.status))}>
                          {LEAVE_STATUS_LABEL[leave.status]}
                        </Badge>
                        {leave.status === "PENDING" ? (
                          <>
                            <Button size="sm" variant="outline" onClick={() => void reviewLeave(leave.id, "APPROVED")}>
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-rose-700/30 text-rose-900 hover:bg-rose-50"
                              onClick={() => void reviewLeave(leave.id, "REJECTED")}
                            >
                              Reject
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      )}

      <EmployeeDetailDrawer
        userId={drawerUserId}
        open={Boolean(drawerUserId)}
        onOpenChange={(open) => !open && setDrawerUserId(null)}
        onUpdated={() => void loadUsers()}
      />
    </PageShell>
  );
}
