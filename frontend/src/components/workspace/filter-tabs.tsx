import { cn } from "@/lib/utils";

export type FilterTab<T extends string> = { key: T; label: string; count?: number };

/** The one pill-style segmented filter used on Tasks, Projects and Files. */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  tabs: FilterTab<T>[];
  value: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("hop-scrollbar-hidden -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5", className)}
    >
      {tabs.map((tab) => {
        const active = value === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.key)}
            className={cn(
              "inline-flex h-8 max-lg:h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
              active
                ? "border-hop-forest bg-hop-forest text-white"
                : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30",
            )}
          >
            {tab.label}
            {tab.count != null ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs tabular-nums",
                  active ? "bg-white/15 text-white" : "bg-hop-paper text-hop-slate",
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
