import { ArrowUpRight, FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { statusBadgeClass } from "@/lib/design-tokens";
import { STATUS_OPTIONS, type ProjectStatus } from "@/lib/projects/workspace-types";

function projectStatusLabel(status: string) {
  return STATUS_OPTIONS.find((s) => s.value === (status as ProjectStatus))?.label ?? status.replace(/_/g, " ");
}

export function ChatMessageProjectCard({
  metadata,
  mine,
  onOpenProject,
}: {
  metadata: Record<string, unknown>;
  mine: boolean;
  onOpenProject: (projectId: string) => void;
}) {
  const projectId = typeof metadata.projectId === "string" ? metadata.projectId : "";
  const name = typeof metadata.projectName === "string" ? metadata.projectName : "Project";
  const status = typeof metadata.status === "string" ? metadata.status : "PLANNING";
  const progress = typeof metadata.progress === "number" ? metadata.progress : null;

  if (!projectId) return null;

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
            <FolderKanban className="h-4 w-4" />
          </span>
          <p className={cn("truncate text-sm font-semibold", mine ? "text-white" : "text-hop-ink")}>
            {name}
          </p>
        </div>
        <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs font-medium", statusBadgeClass(status))}>
          {projectStatusLabel(status)}
        </span>
      </div>
      {progress != null ? (
        <div className="mt-3">
          <div className={cn("mb-1 flex justify-between text-xs", mine ? "text-white/70" : "text-hop-slate")}>
            <span>Progress</span>
            <span>{progress}%</span>
          </div>
          <div className={cn("h-1.5 overflow-hidden rounded-full", mine ? "bg-white/20" : "bg-hop-ink/10")}>
            <div className="h-full rounded-full bg-hop-forest" style={{ width: `${progress}%` }} />
          </div>
        </div>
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
          onClick={() => onOpenProject(projectId)}
        >
          Open project
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
