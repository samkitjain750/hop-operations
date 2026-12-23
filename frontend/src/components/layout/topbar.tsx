import { useCallback } from "react";
import { apiFetch } from "@/lib/api";
import { LogOut, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from "react-router-dom";
import { HOP_LOGO_SRC } from "@/components/layout/brand";
import { useUIStore } from "@/lib/state/ui-store";
import { initials as initialsOf } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

export type TopbarUser = {
  role: "ADMIN" | "EMPLOYEE";
  fullName: string;
  avatarUrl: string | null;
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const SHORTCUT_HINT = isMac ? "⌘K" : "Ctrl K";

export function Topbar({ user = null }: { user?: TopbarUser | null } = {}) {
  const navigate = useNavigate();
  const setCommandOpen = useUIStore((s) => s.setCommandOpen);

  const role = user?.role ?? null;
  const fullName = user?.fullName ?? "";
  const avatarUrl = user?.avatarUrl ?? null;

  const onLogout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST", credentials: "include" });
    navigate("/login");
  }, [navigate]);

  const initials = initialsOf(fullName);

  return (
    <header className="sticky top-0 z-30 w-full shrink-0 border-b border-hop-ink/8 bg-hop-white">
      <div className="flex h-14 w-full items-center gap-3 px-3 lg:px-5">
        <Link to="/dashboard" aria-label="HOP home" className="flex h-11 shrink-0 items-center lg:hidden">
          <img src={HOP_LOGO_SRC} alt="HOP" className="h-8 w-auto rounded-md object-contain" />
        </Link>

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          aria-label="Search"
          title={`Search (${SHORTCUT_HINT})`}
          className={cn(
            "flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl bg-hop-paper px-3 text-left text-sm text-hop-slate lg:max-w-md max-lg:ml-auto max-lg:h-11 max-lg:w-11 max-lg:flex-none max-lg:justify-center max-lg:px-0",
            "transition-colors hover:bg-hop-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/25",
          )}
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate max-lg:hidden">Search tasks, projects, people…</span>
          <kbd className="hidden shrink-0 rounded-md border border-hop-ink/10 bg-hop-white px-1.5 py-0.5 text-xs font-medium text-hop-slate lg:inline">
            {SHORTCUT_HINT}
          </kbd>
        </button>

        <div className="flex shrink-0 items-center gap-1 lg:ml-auto">
          {role ? (
            <span
              className={cn(
                "mr-1 hidden rounded-full px-2.5 py-1 text-xs font-medium lg:inline-flex",
                role === "ADMIN"
                  ? "bg-hop-mint/35 text-hop-forest"
                  : "bg-hop-paper text-hop-slate",
              )}
            >
              {role === "ADMIN" ? "Admin" : "Member"}
            </span>
          ) : null}

          <button
            type="button"
            className="flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-1 hover:bg-hop-paper lg:min-h-0 lg:pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/25"
            onClick={() => navigate("/profile")}
            aria-label={fullName ? `Open profile for ${fullName}` : "Open profile"}
          >
            <Avatar size="sm" className="h-8 w-8 rounded-full after:rounded-full after:border-hop-ink/10">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
              <AvatarFallback className="rounded-full bg-hop-forest text-xs font-semibold text-hop-paper">
                {initials}
              </AvatarFallback>
            </Avatar>
            {fullName ? (
              <span className="hidden max-w-[9rem] truncate text-sm font-medium text-hop-ink lg:inline">
                {fullName}
              </span>
            ) : null}
          </button>

          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden h-9 w-9 rounded-full text-hop-slate hover:bg-rose-500/10 hover:text-rose-700 lg:inline-flex"
            onClick={() => void onLogout()}
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
