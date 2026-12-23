import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CalendarCheck2, FolderPlus, History, Plus } from "lucide-react";
import { Command, CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { navGroupsForRole } from "@/components/layout/nav-items";
import { apiFetch } from "@/lib/api";
import { useUIStore } from "@/lib/state/ui-store";
import type { UserRole } from "@/types";

type SearchItem = {
  id: string;
  type: "task" | "project" | "employee" | "notification";
  title: string;
  subtitle: string;
  href: string;
};

const RECENT_KEY = "hop.palette.recent";
const RECENT_MAX = 5;

function readRecent(): SearchItem[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as SearchItem[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function rememberRecent(item: SearchItem) {
  try {
    const next = [item, ...readRecent().filter((r) => !(r.type === item.type && r.id === item.id))].slice(0, RECENT_MAX);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: recents are optional */
  }
}

const TYPE_LABEL: Record<SearchItem["type"], string> = {
  task: "Tasks",
  project: "Projects",
  employee: "People",
  notification: "Notifications",
};

/** Cmd/Ctrl+K palette: jump to any page (same nav list as the sidebar) or search tasks, projects and people. */
export function CommandPalette({ role }: { role: UserRole }) {
  const navigate = useNavigate();
  const open = useUIStore((s) => s.commandOpen);
  const setOpen = useUIStore((s) => s.setCommandOpen);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const [searching, setSearching] = useState(false);

  const navItems = useMemo(() => navGroupsForRole(role).flatMap((g) => g.items), [role]);
  const term = query.trim().toLowerCase();
  const visibleNav = useMemo(
    () => (term ? navItems.filter((item) => item.label.toLowerCase().includes(term)) : navItems),
    [navItems, term],
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setSearching(false);
    }
  }, [open]);

  useEffect(() => {
    if (term.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void apiFetch(`/api/search?q=${encodeURIComponent(query.trim())}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((body) => {
          if (cancelled) return;
          setResults(body?.success ? (body.data as SearchItem[]) : []);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, query]);

  function go(href: string) {
    setOpen(false);
    navigate(href);
  }

  function openResult(item: SearchItem) {
    rememberRecent(item);
    go(item.href);
  }

  async function checkIn() {
    setOpen(false);
    try {
      const res = await apiFetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "CHECK_IN" }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) toast.error(body?.message ?? "Unable to check in");
      else toast.success("Checked in");
    } catch {
      toast.error("Network error while checking in");
    }
  }

  const actions = useMemo(
    () => [
      { id: "new-task", label: "New task", icon: Plus, run: () => go("/tasks?new=1") },
      { id: "new-project", label: "New project", icon: FolderPlus, run: () => go("/projects?new=1") },
      { id: "check-in", label: "Check in", icon: CalendarCheck2, run: () => void checkIn() },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const visibleActions = useMemo(
    () => (term ? actions.filter((a) => a.label.toLowerCase().includes(term)) : actions),
    [actions, term],
  );
  const recent = useMemo(() => (open && !term ? readRecent() : []), [open, term]);

  const grouped = useMemo(() => {
    const map = new Map<SearchItem["type"], SearchItem[]>();
    for (const item of results) map.set(item.type, [...(map.get(item.type) ?? []), item]);
    return Array.from(map.entries());
  }, [results]);

  const nothing = visibleNav.length === 0 && visibleActions.length === 0 && results.length === 0;

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search and jump"
      description="Go to a page, or search tasks, projects and people."
      className="sm:max-w-lg"
    >
      <Command shouldFilter={false} className="bg-hop-white text-hop-ink">
        <CommandInput
          placeholder="Search tasks, projects, people, or go to a page…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          {visibleActions.length ? (
            <CommandGroup heading="Actions">
              {visibleActions.map((action) => {
                const Icon = action.icon;
                return (
                  <CommandItem key={action.id} value={`action-${action.id}`} onSelect={action.run}>
                    <Icon className="text-hop-slate" />
                    {action.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ) : null}
          {recent.length ? (
            <CommandGroup heading="Recent">
              {recent.map((item) => (
                <CommandItem key={`recent-${item.type}-${item.id}`} value={`recent-${item.type}-${item.id}`} onSelect={() => openResult(item)}>
                  <History className="text-hop-slate" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-hop-ink">{item.title}</span>
                    {item.subtitle ? <span className="truncate text-xs text-hop-slate">{item.subtitle}</span> : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {visibleNav.length ? (
            <CommandGroup heading="Go to">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem key={item.href} value={`nav-${item.href}`} onSelect={() => go(item.href)}>
                    <Icon className="text-hop-slate" />
                    {item.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ) : null}
          {grouped.map(([type, items]) => (
            <CommandGroup key={type} heading={TYPE_LABEL[type]}>
              {items.map((item) => (
                <CommandItem key={`${item.type}-${item.id}`} value={`${item.type}-${item.id}`} onSelect={() => openResult(item)}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-hop-ink">{item.title}</span>
                    {item.subtitle ? <span className="truncate text-xs text-hop-slate">{item.subtitle}</span> : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {searching ? <p className="px-3 py-3 text-center text-xs text-hop-slate">Searching…</p> : null}
          {!searching && nothing ? (
            <p className="px-3 py-6 text-center text-sm text-hop-slate">No results for “{query.trim()}”.</p>
          ) : null}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
