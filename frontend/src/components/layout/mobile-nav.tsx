import { useCallback, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Ellipsis, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useInboxUnread } from "@/lib/use-inbox-unread";
import { apiFetch } from "@/lib/api";
import type { UserRole } from "@/types";
import { adminItems, moreItems, pathMatches, workItems, type NavItem } from "@/components/layout/nav-items";

function MoreLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const location = useLocation();
  const active = pathMatches(location.pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      to={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-xl px-3 text-base font-medium transition-colors",
        active ? "bg-hop-forest text-white" : "text-hop-ink hover:bg-hop-paper",
      )}
    >
      <Icon className={cn("h-5 w-5 shrink-0", active ? "text-white" : "text-hop-slate")} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * Bottom sheet opened by the "More" tab. The bottom bar already holds the four Work pages,
 * so the sheet lists only what the bar cannot: More, Admin, and Log out.
 */
export function MoreSheet({
  open,
  onClose,
  role,
}: {
  open: boolean;
  onClose: () => void;
  role: UserRole;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    onClose();
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const onLogout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST", credentials: "include" });
    navigate("/login");
  }, [navigate]);

  if (!open) return null;

  const groups: Array<{ label: string; items: NavItem[] }> = [{ label: "More", items: moreItems }];
  if (role === "ADMIN") groups.push({ label: "Admin", items: adminItems });

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button
        type="button"
        className="absolute inset-0 bg-hop-ink/40"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="More"
        className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-hop-white px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(23,26,24,0.12)]"
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-hop-ink/15" aria-hidden />
        {groups.map((group) => (
          <section key={group.label} className="mb-2">
            <h2 className="px-3 pb-1 pt-2 text-sm font-medium text-hop-slate">{group.label}</h2>
            <ul>
              {group.items.map((item) => (
                <li key={item.href}>
                  <MoreLink item={item} onNavigate={onClose} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className="mt-1 border-t border-hop-ink/10 pt-2">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-base font-medium text-rose-800 hover:bg-rose-50"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}

/** The Work pages plus More. Same bar on phones and tablets. */
export function MobileBottomTabs({ moreOpen, onOpenMore, role }: { moreOpen: boolean; onOpenMore: () => void; role: UserRole }) {
  const location = useLocation();
  const inboxUnread = useInboxUnread();
  const moreItemsForRole = role === "ADMIN" ? [...moreItems, ...adminItems] : moreItems;
  const moreActive = moreOpen || moreItemsForRole.some((item) => pathMatches(location.pathname, item.href));

  const tabClass = (active: boolean) =>
    cn(
      "flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium",
      active ? "text-hop-forest" : "text-hop-slate",
    );

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hop-ink/10 bg-hop-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="grid grid-cols-6">
        {workItems.map((item) => {
          const active = !moreOpen && pathMatches(location.pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link to={item.href} aria-current={active ? "page" : undefined} className={tabClass(active)}>
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.href === "/inbox" && inboxUnread > 0 ? (
                    <span
                      aria-label={`${inboxUnread} unread`}
                      className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-hop-press px-1 text-xs font-semibold leading-none text-hop-ink"
                    >
                      {inboxUnread > 9 ? "9+" : inboxUnread}
                    </span>
                  ) : null}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onOpenMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={tabClass(moreActive)}
          >
            <Ellipsis className="h-5 w-5" />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
