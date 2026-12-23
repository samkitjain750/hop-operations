import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** One loading pattern for card grids (tasks, projects, files). */
export function CardGridSkeleton({
  count = 6,
  className,
  itemClassName,
}: {
  count?: number;
  className?: string;
  itemClassName?: string;
}) {
  return (
    <div
      className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", className)}
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className={cn("h-36 rounded-xl bg-hop-paper", itemClassName)} />
      ))}
    </div>
  );
}

/** Loading shell for a full workspace page (title row, main sheet, side rail). */
export function WorkspaceSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-4", className)} role="status" aria-label="Loading">
      <Skeleton className="h-10 w-2/3 max-w-md rounded-xl bg-hop-paper" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-[26rem] rounded-xl bg-hop-paper" />
        <Skeleton className="h-64 rounded-xl bg-hop-paper" />
      </div>
    </div>
  );
}

/** One empty pattern: dashed panel, icon, title, optional hint and action. */
export function EmptyPanel({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-hop-ink/15 px-6 py-14 text-center",
        className,
      )}
    >
      {icon ? <div className="text-hop-slate [&_svg]:h-6 [&_svg]:w-6">{icon}</div> : null}
      <p className="text-sm font-medium text-hop-ink">{title}</p>
      {description ? <p className="max-w-sm text-sm text-hop-slate">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
