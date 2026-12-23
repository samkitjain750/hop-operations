import { useCallback, useState } from "react";
import { Activity, ChevronDown } from "lucide-react";
import { formatDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type ActivityEntry = {
  id: string;
  fullName?: string | null;
  action: string;
  createdAt: string;
};

const ACTIVITY_OPEN_KEY = "hop.workspace.activity.open";

/** Desktop open state for the activity panel; remembered across visits. Closed by default to give the page room. */
export function useActivityPanel() {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(ACTIVITY_OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = useCallback(() => {
    setOpen((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(ACTIVITY_OPEN_KEY, next ? "1" : "0");
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);
  return { open, toggle };
}

/** Header button that shows or hides the activity panel. Desktop only; below lg the feed is a collapsible block. */
export function ActivityToggleButton({
  open,
  onToggle,
  count,
}: {
  open: boolean;
  onToggle: () => void;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={open}
      aria-controls="workspace-activity-panel"
      className={cn(
        "hidden h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/35 lg:inline-flex",
        open
          ? "border-hop-forest bg-hop-mint/25 text-hop-forest"
          : "border-hop-ink/15 bg-hop-white text-hop-ink hover:bg-hop-paper",
      )}
    >
      <Activity className="h-4 w-4" aria-hidden />
      Activity
      {count > 0 ? <span className="text-xs font-normal text-hop-slate">{count}</span> : null}
    </button>
  );
}

/** Right-hand activity feed shared by the task and project workspaces. */
export function WorkspaceActivity({
  activity,
  children,
  className,
  showOnMobile = true,
  desktopOpen = true,
}: {
  activity: ActivityEntry[];
  /** Below lg the feed is stacked under the page. Show it on the first tab only, collapsed by default. */
  showOnMobile?: boolean;
  /** At lg and above the panel is shown only while open. */
  desktopOpen?: boolean;
  /** Optional blocks rendered above the feed (e.g. linked chats). */
  children?: React.ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      id="workspace-activity-panel"
      className={cn(
        "relative z-10 flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-t border-hop-ink/10 bg-hop-paper lg:h-full lg:w-72 lg:border-l lg:border-t-0",
        !showOnMobile && "max-lg:hidden",
        !desktopOpen && "lg:hidden",
        className,
      )}
    >
      {children}
      <div className="hop-scrollbar-hidden min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 border-b border-hop-ink/10 bg-hop-paper">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls="workspace-activity-list"
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-hop-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-hop-forest/35 max-lg:cursor-pointer lg:pointer-events-none"
          >
            <Activity className="h-4 w-4 text-hop-forest" />
            Activity
            {activity.length ? <span className="text-xs font-normal text-hop-slate lg:hidden">({activity.length})</span> : null}
            <ChevronDown
              className={cn("ml-auto h-4 w-4 text-hop-slate transition-transform lg:hidden", expanded && "rotate-180")}
              aria-hidden
            />
          </button>
        </div>
        <ul id="workspace-activity-list" className={cn("space-y-2.5 p-4", !expanded && "max-lg:hidden")}>
          {activity.length === 0 ? (
            <li className="rounded-xl border border-dashed border-hop-ink/15 px-4 py-8 text-center text-xs text-hop-slate">
              No activity yet
            </li>
          ) : (
            activity.map((a) => (
              <li
                key={a.id}
                className="relative rounded-xl border border-hop-ink/10 bg-hop-white py-3 pl-5 pr-3"
              >
                <span className="absolute left-2 top-4 h-1.5 w-1.5 rounded-full bg-hop-forest" />
                <p className="text-xs leading-relaxed text-hop-ink/80">
                  <span className="font-medium text-hop-ink">{a.fullName ?? "System"}</span> {a.action}
                </p>
                <p className="mt-1 text-xs text-hop-slate">{formatDateTime(a.createdAt)}</p>
              </li>
            ))
          )}
        </ul>
      </div>
    </aside>
  );
}
