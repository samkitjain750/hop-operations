import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";
import { navGroupsForRole, pathMatches, type NavItem } from "@/components/layout/nav-items";
import { HOP_LOGO_SRC } from "@/components/layout/brand";

function NavLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const location = useLocation();
  const active = pathMatches(location.pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      to={item.href}
      title={collapsed ? item.label : undefined}
      className={cn(
        "relative flex items-center rounded-lg py-2 text-[13px] font-medium transition-colors",
        collapsed ? "mx-2 justify-center px-0" : "mx-2 gap-2.5 px-3",
        active
          ? "bg-white text-hop-forest shadow-sm"
          : "text-white/70 hover:bg-white/10 hover:text-white",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-hop-forest" : "opacity-80")} />
      {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
    </Link>
  );
}

function NavGroup({
  label,
  items,
  collapsed,
}: {
  label: string;
  items: NavItem[];
  collapsed: boolean;
}) {
  if (!items.length) return null;

  return (
    <div className="mb-3">
      {collapsed ? (
        <div className="mx-3 mb-2 border-t border-white/10" />
      ) : (
        <p className="mb-1 px-5 py-1.5 text-xs font-medium text-white/70">{label}</p>
      )}
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.href}>
            <NavLink item={item} collapsed={collapsed} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sidebar({
  role,
  collapsed,
  onToggleCollapsed,
}: {
  role: UserRole;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const groups = useMemo(() => navGroupsForRole(role), [role]);

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-width)] flex-col bg-hop-forest transition-[width] duration-200 lg:flex">
      <div
        className={cn(
          "flex shrink-0 items-center border-b border-white/10",
          collapsed ? "h-16 justify-center px-2" : "h-16 flex-col items-start justify-center gap-0.5 px-5",
        )}
      >
        <img
          src={HOP_LOGO_SRC}
          alt="HOP"
          className={cn("w-auto object-contain brightness-110", collapsed ? "h-6 max-w-[3.25rem]" : "h-8")}
        />
        {collapsed ? null : <p className="text-xs text-white/70">House of Print</p>}
      </div>

      <nav className="hop-scrollbar-hidden flex-1 overflow-y-auto px-0 py-4">
        {groups.map((group) => (
          <NavGroup key={group.label} label={group.label} items={group.items} collapsed={collapsed} />
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-2">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={cn(
            "flex h-9 w-full items-center rounded-lg text-white/65 hover:bg-white/10 hover:text-white",
            collapsed ? "justify-center" : "gap-2.5 px-3",
          )}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          title={collapsed ? "Expand menu" : "Collapse menu"}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {collapsed ? null : <span className="text-[13px] font-medium">Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
