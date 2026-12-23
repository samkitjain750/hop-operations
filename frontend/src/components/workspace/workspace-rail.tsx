import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

export type RailItem<K extends string> = { key: K; label: string; icon: LucideIcon };
export type OnlineProfile = { id: string; fullName?: string | null; avatarUrl?: string | null };

/** Outer card frame for the task / project workspace pages. */
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
      <div className="relative flex h-full min-h-0 w-full flex-col overflow-y-auto overflow-x-hidden lg:flex-row lg:overflow-hidden">
        {children}
      </div>
    </div>
  );
}

/** Left rail shared by the task and project workspaces: identity tile, section nav, who is online. */
export function WorkspaceRail<K extends string>({
  icon: Icon,
  kind,
  subtitle,
  items,
  active,
  onSelect,
  navPrefix,
  online,
}: {
  icon: LucideIcon;
  kind: string;
  subtitle?: string | null;
  items: RailItem<K>[];
  active: K;
  onSelect: (key: K) => void;
  navPrefix?: ReactNode;
  online: OnlineProfile[];
}) {
  return (
    <aside className="relative z-20 flex w-full shrink-0 flex-col overflow-hidden border-b border-hop-ink/10 bg-hop-paper lg:h-full lg:w-56 lg:border-b-0 lg:border-r">
      <div className="hidden shrink-0 border-b border-hop-ink/10 px-4 py-4 lg:block">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-hop-forest">
          <Icon className="h-5 w-5 text-white" />
        </div>
        <p className="mt-3 text-xs font-medium text-hop-slate">{kind}</p>
        {subtitle ? <p className="mt-1 truncate text-xs text-hop-slate">{subtitle}</p> : null}
      </div>
      <nav className="hop-scrollbar-hidden flex shrink-0 gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:overflow-visible lg:px-3 lg:py-4">
        {navPrefix}
        {items.map(({ key, label, icon: ItemIcon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            aria-current={active === key ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1.5 py-2 text-center text-xs font-medium transition-colors lg:w-full lg:flex-none lg:flex-row lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-left lg:text-sm",
              active === key
                ? "bg-hop-mint/40 text-hop-forest"
                : "text-hop-slate hover:bg-hop-white hover:text-hop-ink",
            )}
          >
            <ItemIcon className={cn("h-4 w-4", active === key ? "text-hop-forest" : "text-hop-slate")} />
            <span className="max-w-full truncate">{label}</span>
          </button>
        ))}
      </nav>
      <div className="mt-auto hidden shrink-0 border-t border-hop-ink/10 px-4 py-3 lg:block">
        {online.length ? (
          <div className="flex -space-x-2">
            {online.slice(0, 5).map((u) => (
              <Avatar key={u.id} className="h-7 w-7 ring-2 ring-white" title={u.fullName ?? undefined}>
                {u.avatarUrl ? <AvatarImage src={u.avatarUrl} alt={u.fullName ?? ""} /> : null}
                <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                  {initials(u.fullName)}
                </AvatarFallback>
              </Avatar>
            ))}
          </div>
        ) : (
          <span className="text-xs text-hop-slate">Only you</span>
        )}
      </div>
    </aside>
  );
}
