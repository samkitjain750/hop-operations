import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { initials } from "@/lib/ui-helpers";
import { PRINT_STAGE_LABEL, type TaskStatus } from "@/lib/print-stages";
import { statusBadgeClass } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

type UserRow = {
  id: string;
  fullName: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  isActive: boolean;
  employee?: { department: string | null; designation: string | null; phone: string | null } | null;
};

type TaskRow = { id: string; title: string; status: string };

export function EmployeeDetailDrawer({
  userId,
  open,
  onOpenChange,
  onUpdated,
}: {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}) {
  const [user, setUser] = useState<UserRow | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [hours, setHours] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !userId) {
      setUser(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    void (async () => {
      const [empRes, tasksRes, attRes] = await Promise.all([
        apiFetch("/api/employees", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
        apiFetch(`/api/attendance?userId=${encodeURIComponent(userId)}`, { credentials: "include" }),
      ]);

      if (cancelled) return;

      const empBody = await empRes.json();
      const tasksBody = await tasksRes.json();
      const attBody = await attRes.json();

      if (empBody?.success) {
        const rows = empBody.data as Array<{
          user: UserRow;
          department?: string | null;
          designation?: string | null;
          phone?: string | null;
        }>;
        const match = rows.find((r) => r.user.id === userId);
        if (match) {
          setUser({
            ...match.user,
            employee: {
              department: match.department ?? null,
              designation: match.designation ?? null,
              phone: match.phone ?? null,
            },
          });
        }
      }

      if (tasksBody?.success) {
        const all = tasksBody.data as Array<{ id: string; title: string; status: string; assignee?: { id?: string } | null }>;
        setTasks(
          all
            .filter((t) => t.assignee?.id === userId)
            .map((t) => ({ id: t.id, title: t.title, status: t.status })),
        );
      }

      if (attBody?.success && attBody.data?.records) {
        const total = (attBody.data.records as Array<{ totalHours?: number }>).reduce(
          (s, r) => s + (r.totalHours ?? 0),
          0,
        );
        setHours(Number(total.toFixed(1)));
      } else {
        setHours(0);
      }

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  async function toggleStatus() {
    if (!user) return;
    const response = await apiFetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: user.id, isActive: !user.isActive }),
    });
    const body = await response.json();
    if (response.ok && body.success) {
      setUser({ ...user, isActive: !user.isActive });
      toast.success(user.isActive ? `${user.fullName} blocked` : `${user.fullName} unblocked`);
      onUpdated?.();
    } else {
      toast.error(body?.message ?? "Unable to update employee");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full bg-hop-white sm:max-w-md">
        {loading && !user ? (
          <p className="p-4 text-sm text-hop-slate">Loading employee…</p>
        ) : null}
        {user ? (
          <>
            <SheetHeader>
              <SheetTitle>{user.fullName}</SheetTitle>
              <SheetDescription>{user.employee?.designation ?? "Employee"}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6">
              <div className="flex items-center gap-3">
                <Avatar className="h-14 w-14">
                  <AvatarFallback className="text-lg">{initials(user.fullName)}</AvatarFallback>
                </Avatar>
                <div className="space-y-1 text-sm">
                  <p className="flex items-center gap-2 text-hop-ink">
                    <Mail className="h-3.5 w-3.5" /> {user.email}
                  </p>
                  <p className="text-hop-slate">{user.employee?.department ?? "—"}</p>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs",
                      user.isActive
                        ? "border-hop-forest/30 bg-hop-mint/30 text-hop-forest"
                        : "border-rose-700/30 bg-rose-100 text-rose-900",
                    )}
                  >
                    {user.isActive ? "Active" : "Blocked"}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-hop-ink/10 bg-hop-paper p-2 text-center">
                  <p className="text-lg font-semibold tabular-nums text-hop-ink">{tasks.length}</p>
                  <p className="text-xs text-hop-slate">Assigned</p>
                </div>
                <div className="rounded-lg border border-hop-ink/10 bg-hop-paper p-2 text-center">
                  <p className="text-lg font-semibold tabular-nums text-hop-ink">{tasks.filter((t) => t.status === "DONE").length}</p>
                  <p className="text-xs text-hop-slate">Completed</p>
                </div>
                <div className="rounded-lg border border-hop-ink/10 bg-hop-paper p-2 text-center">
                  <p className="text-lg font-semibold tabular-nums text-hop-ink">{hours}h</p>
                  <p className="text-xs text-hop-slate">Hours logged</p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-hop-slate">Recent tasks</p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {tasks.slice(0, 8).map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-hop-ink/10 bg-hop-paper px-2.5 py-1.5 text-xs text-hop-ink"
                    >
                      <span className="min-w-0 truncate">{task.title}</span>
                      <Badge variant="outline" className={cn("shrink-0 text-xs", statusBadgeClass(task.status))}>
                        {PRINT_STAGE_LABEL[task.status as TaskStatus] ?? task.status}
                      </Badge>
                    </div>
                  ))}
                  {tasks.length === 0 ? <p className="text-xs text-hop-slate">No assigned tasks.</p> : null}
                </div>
              </div>

              <Button variant="outline" className="w-full" onClick={() => void toggleStatus()}>
                {user.isActive ? "Block employee" : "Unblock employee"}
              </Button>
            </div>
          </>
        ) : open && userId && !loading ? (
          <p className="p-4 text-sm text-hop-slate">Employee not found.</p>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
