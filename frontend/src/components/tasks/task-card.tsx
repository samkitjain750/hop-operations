import { CalendarClock, CheckSquare, MessageSquare, MoreHorizontal, Paperclip, Trash2 } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PRIORITY_LABEL, priorityBadgeClass, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, PRINT_STAGE_STYLE, type TaskStatus } from "@/lib/print-stages";
import { dueLabel, dueToneClass, initials } from "@/lib/ui-helpers";

export type TaskCardTask = {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string | null;
  commentCount?: number;
  attachmentCount?: number;
  collaboratorCount?: number;
  assignee?: { id?: string; fullName?: string | null } | null;
  project?: { id?: string; name?: string | null } | null;
  subtasks?: Array<{ isDone: boolean }>;
};

type TaskCardProps = {
  task: TaskCardTask;
  onOpen: (taskId: string) => void;
  onDelete?: (task: TaskCardTask) => void;
};

/**
 * One card = one primary button (the title, stretched over the card).
 * The actions menu sits above it as a separate control — no interactive-in-interactive markup.
 */
export function TaskCard({ task, onOpen, onDelete }: TaskCardProps) {
  const due = dueLabel(task.dueDate);
  const subtaskCount = task.subtasks?.length ?? 0;
  const comments = task.commentCount ?? 0;
  const files = task.attachmentCount ?? 0;
  const people = Math.max(task.collaboratorCount ?? 0, task.assignee ? 1 : 0);
  const assigneeName = task.assignee?.fullName?.trim() || "Unassigned";

  return (
    <article className="group relative flex h-full flex-col rounded-xl border border-hop-ink/10 bg-hop-white p-4 transition-colors hover:border-hop-forest/25">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpen(task.id)}
            className="line-clamp-2 text-left text-[15px] font-semibold leading-snug text-hop-ink outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-hop-forest/40"
          >
            {task.title}
          </button>
          <p className="mt-1 truncate text-sm text-hop-slate">{task.project?.name ?? "No project"}</p>
        </div>
        {onDelete ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="relative z-10 h-8 w-8 shrink-0 text-hop-slate"
                  aria-label={`Actions for ${task.title}`}
                />
              }
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40 border-hop-ink/10 bg-hop-white">
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(task)}>
                <Trash2 className="h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className={cn("hop-stamp", PRINT_STAGE_STYLE[task.status])}>{PRINT_STAGE_LABEL[task.status]}</span>
        <span className={priorityBadgeClass(task.priority)}>{PRIORITY_LABEL[task.priority]}</span>
        {task.status !== "DONE" ? (
          <span className={cn("inline-flex items-center gap-1 text-xs", dueToneClass(due.state))}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            {due.text}
          </span>
        ) : null}
      </div>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-3 border-t border-hop-ink/8 pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar size="sm" className="h-7 w-7">
              <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                {initials(task.assignee?.fullName)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate text-xs font-medium text-hop-ink">{assigneeName}</span>
            {people > 1 ? <span className="shrink-0 text-xs text-hop-slate">+{people - 1}</span> : null}
          </div>
          <div className="flex shrink-0 items-center gap-2 text-xs text-hop-slate">
            {subtaskCount > 0 ? (
              <span className="flex items-center gap-0.5" title={`${subtaskCount} subtasks`}>
                <CheckSquare className="h-3.5 w-3.5" aria-hidden />
                {subtaskCount}
                <span className="sr-only"> subtasks</span>
              </span>
            ) : null}
            {comments > 0 ? (
              <span className="flex items-center gap-0.5" title={`${comments} comments`}>
                <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                {comments}
                <span className="sr-only"> comments</span>
              </span>
            ) : null}
            {files > 0 ? (
              <span className="flex items-center gap-0.5" title={`${files} files`}>
                <Paperclip className="h-3.5 w-3.5" aria-hidden />
                {files}
                <span className="sr-only"> files</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
