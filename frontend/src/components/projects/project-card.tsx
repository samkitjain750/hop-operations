import { CalendarClock, CheckSquare } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { PRIORITY_LABEL, priorityBadgeClass, type TaskPriority } from "@/lib/design-tokens";
import { dueLabel, dueToneClass, initials } from "@/lib/ui-helpers";
import { projectStatusOption, type ProjectStatus } from "@/lib/projects/workspace-types";

export type ProjectCardMember = {
  id: string;
  fullName: string;
};

export type ProjectCardItem = {
  id: string;
  name: string;
  clientName?: string | null;
  endDate?: string | null;
  uiStatus: ProjectStatus;
  priority?: string;
  taskCount?: number;
  memberCount?: number;
  members?: ProjectCardMember[];
};

type ProjectCardProps = {
  project: ProjectCardItem;
  onOpen: (id: string) => void;
};

export function ProjectCard({ project, onOpen }: ProjectCardProps) {
  const due = dueLabel(project.endDate);
  const priority = (project.priority ?? "MEDIUM") as TaskPriority;
  const status = projectStatusOption(project.uiStatus);
  const members = project.members ?? [];
  const memberCount = project.memberCount ?? members.length;
  const tasks = project.taskCount ?? 0;
  const lead = members[0];
  const leadName = lead?.fullName?.trim() || (memberCount > 0 ? `${memberCount} members` : "No members");

  return (
    <article className="group relative flex h-full flex-col rounded-xl border border-hop-ink/10 bg-hop-white p-4 transition-colors hover:border-hop-forest/25">
      <button
        type="button"
        onClick={() => onOpen(project.id)}
        className="line-clamp-2 text-left text-[15px] font-semibold leading-snug text-hop-ink outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-hop-forest/40"
      >
        {project.name}
      </button>
      <p className="mt-1 truncate text-sm text-hop-slate">{project.clientName || "No client"}</p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className={cn("hop-stamp", status?.tone)}>{status?.label ?? project.uiStatus}</span>
        <span className={priorityBadgeClass(priority)}>{PRIORITY_LABEL[priority] ?? priority}</span>
        <span className={cn("inline-flex items-center gap-1 text-xs", dueToneClass(due.state))}>
          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
          {due.text}
        </span>
      </div>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-3 border-t border-hop-ink/8 pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar size="sm" className="h-7 w-7">
              <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                {initials(lead?.fullName)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate text-xs font-medium text-hop-ink">{leadName}</span>
            {memberCount > 1 ? <span className="shrink-0 text-xs text-hop-slate">+{memberCount - 1}</span> : null}
          </div>
          {tasks > 0 ? (
            <span className="flex shrink-0 items-center gap-0.5 text-xs text-hop-slate" title={`${tasks} tasks`}>
              <CheckSquare className="h-3.5 w-3.5" aria-hidden />
              {tasks}
              <span className="sr-only"> tasks</span>
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
