import { ArrowUpRight, CalendarClock, SquareKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTimeShort } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { statusBadgeClass } from "@/lib/design-tokens";

function taskStatusLabel(status: string) {
  if (status === "TODO") return "Todo";
  if (status === "IN_PROGRESS") return "In progress";
  if (status === "REVIEW") return "Review";
  if (status === "DONE") return "Completed";
  return status.replace(/_/g, " ");
}

export function ChatMessageTaskCard({
  metadata,
  mine,
  onOpenTask,
}: {
  metadata: Record<string, unknown>;
  mine: boolean;
  onOpenTask: (taskId: string) => void;
}) {
  const taskId = typeof metadata.taskId === "string" ? metadata.taskId : "";
  const title = typeof metadata.taskTitle === "string" ? metadata.taskTitle : "Task";
  const status = typeof metadata.taskStatus === "string" ? metadata.taskStatus : "TODO";
  const projectName = typeof metadata.projectName === "string" ? metadata.projectName : null;
  const dueRaw = metadata.dueDate;
  const due = typeof dueRaw === "string" && dueRaw ? formatDateTimeShort(dueRaw) : null;

  if (!taskId) return null;

  return (
    <div
      className={cn(
        "w-full min-w-0 rounded-xl border px-3 py-3 text-left",
        mine
          ? "border-white/20 bg-white/10"
          : "border-hop-ink/10 bg-hop-paper",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-hop-forest text-white">
            <SquareKanban className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className={cn("truncate text-sm font-semibold", mine ? "text-white" : "text-hop-ink")}>
              {title}
            </p>
            {projectName ? (
              <p className={cn("truncate text-xs", mine ? "text-white/70" : "text-hop-slate")}>{projectName}</p>
            ) : null}
          </div>
        </div>
        <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs font-medium", statusBadgeClass(status))}>
          {taskStatusLabel(status)}
        </span>
      </div>
      {due ? (
        <p className={cn("mt-2 flex items-center gap-1.5 text-xs", mine ? "text-white/75" : "text-hop-slate")}>
          <CalendarClock className="h-3.5 w-3.5" />
          {due}
        </p>
      ) : null}
      <div className="mt-3 flex justify-end">
        <Button
          type="button"
          size="sm"
          variant={mine ? "secondary" : "default"}
          className={cn(
            "h-8 gap-1 text-xs",
            mine && "border-white/20 bg-white/15 text-white hover:bg-white/25",
          )}
          onClick={() => onOpenTask(taskId)}
        >
          Open task
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
