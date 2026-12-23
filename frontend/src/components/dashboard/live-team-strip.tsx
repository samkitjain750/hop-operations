import { Link } from "react-router-dom";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/ui-helpers";

type LiveEmployee = {
  id: string;
  fullName: string;
  status: string;
  workDurationMinutes?: number;
};

export function LiveTeamStrip({
  employees,
  counts,
  onEmployeeClick,
  href = "/attendance/history",
  linkLabel = "View all history",
}: {
  employees: LiveEmployee[];
  counts?: { online: number; onBreak: number; offline: number };
  onEmployeeClick?: (employeeId: string) => void;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="space-y-3">
      {counts ? (
        <div className="flex flex-wrap gap-3 text-xs text-hop-slate">
          <span>
            <span className="font-medium text-hop-ink">{counts.online}</span> online
          </span>
          <span>
            <span className="font-medium text-hop-ink">{counts.onBreak}</span> break
          </span>
        </div>
      ) : null}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {employees.length === 0 ? (
          <p className="text-xs text-hop-slate">No check-ins today.</p>
        ) : (
          employees.map((emp) => (
            <button
              key={emp.id}
              type="button"
              onClick={() => onEmployeeClick?.(emp.id)}
              className={cn(
                "min-w-[120px] shrink-0 rounded-xl border border-hop-ink/10 bg-hop-paper p-2.5 text-left transition",
                onEmployeeClick && "hover:border-hop-forest/30 hover:bg-hop-mint/20",
              )}
            >
              <div className="flex items-center gap-2">
                <Avatar size="sm">
                  <AvatarFallback className="text-xs">{initials(emp.fullName)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-hop-ink">{emp.fullName}</p>
                  <p className="text-xs text-hop-slate">{emp.status.replace("_", " ")}</p>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
      <Link to={href} className="inline-flex text-xs font-medium text-hop-forest hover:underline max-lg:min-h-10 max-lg:items-center">
        {linkLabel}
      </Link>
    </div>
  );
}
