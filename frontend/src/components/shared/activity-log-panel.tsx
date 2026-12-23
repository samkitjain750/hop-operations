import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyRows, ErrorState, LoadingState } from "@/components/shared/page-states";
import { formatDateTimeMedium } from "@/lib/datetime";
import { hop } from "@/lib/design-tokens";
import { initials } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

type ActivityLog = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  createdAt: string;
  user?: { id?: string; fullName?: string | null; email?: string | null } | null;
};

const PAGE_SIZE = 25;

const ENTITY_LABEL: Record<string, string> = {
  TASK: "Task",
  PROJECT: "Project",
  ATTENDANCE: "Attendance",
  CHAT: "Chat",
  EMPLOYEE: "Employee",
  LEAVE: "Leave",
  FINANCE: "Finance",
  FILE: "File",
};

const TYPE_OPTIONS = ["ALL", ...Object.keys(ENTITY_LABEL)];

function entityLabel(type: string) {
  if (ENTITY_LABEL[type]) return ENTITY_LABEL[type];
  const lower = type.replace(/_/g, " ").toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function relativeTime(value: string, now = Date.now()) {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 45) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Admin-only list of recent activity: who did what, on which entity, and when. */
export function ActivityLogPanel() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [debounced, setDebounced] = useState("");
  const [type, setType] = useState("ALL");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(filter.trim()), 250);
    return () => clearTimeout(timer);
  }, [filter]);

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (debounced) params.set("search", debounced);
      if (type !== "ALL") params.set("type", type);
      if (cursor) params.set("before", cursor);
      const res = await apiFetch(`/api/activity-logs?${params}`, { credentials: "include", cache: "no-store" });
      const body = await res.json();
      if (!res.ok || !body.success) throw new Error(body.message ?? "Unable to load activity");
      return body.data as { items: ActivityLog[]; nextCursor: string | null };
    },
    [debounced, type],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPage(null);
      setLogs(page.items);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error while loading activity");
    } finally {
      setLoading(false);
    }
  }, [fetchPage]);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(nextCursor);
      setLogs((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to load more activity");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  const rows = logs;
  const shown = logs;

  return (
    <div>
      <div className="border-b border-hop-ink/10 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" />
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by person, action or type"
            aria-label="Filter activity"
            className={cn(hop.input, "pl-9")}
          />
        </div>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          aria-label="Filter by type"
          className={cn(hop.input, "w-auto min-w-36")}
        >
          {TYPE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option === "ALL" ? "All types" : entityLabel(option)}
            </option>
          ))}
        </select>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading activity…" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <EmptyRows message={debounced || type !== "ALL" ? "No activity matches your filter." : "No activity recorded yet."} />
      ) : (
        <>
          <ul className="divide-y divide-hop-ink/10">
            {shown.map((log) => {
              const name = log.user?.fullName?.trim() || "System";
              return (
                <li key={log.id} className="flex items-start gap-3 px-4 py-3">
                  <Avatar size="sm" className="mt-0.5">
                    <AvatarFallback className="bg-hop-mint/40 text-xs font-semibold text-hop-forest">
                      {initials(name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-hop-ink">
                      <span className="font-medium">{name}</span> {log.action}
                    </p>
                    <p className="mt-0.5 text-xs text-hop-slate">
                      {entityLabel(log.entityType)}
                      {log.entityId ? ` · ${String(log.entityId).slice(0, 8)}` : ""}
                    </p>
                  </div>
                  <time
                    dateTime={log.createdAt}
                    title={formatDateTimeMedium(log.createdAt)}
                    className="shrink-0 text-right text-xs tabular-nums text-hop-slate"
                  >
                    <span className="block text-hop-ink">{relativeTime(log.createdAt)}</span>
                    <span className="block">{formatDateTimeMedium(log.createdAt)}</span>
                  </time>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-hop-ink/10 px-4 py-3">
            <p className="text-xs text-hop-slate">
              Showing {shown.length}
              {nextCursor ? "+" : ""} {shown.length === 1 ? "entry" : "entries"}
            </p>
            {nextCursor ? (
              <Button type="button" variant="outline" size="sm" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? "Loading…" : "Load more"}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
