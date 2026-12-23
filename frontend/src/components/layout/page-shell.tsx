import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { hop } from "@/lib/design-tokens";
import { Button } from "@/components/ui/button";

type PageShellProps = {
  children: ReactNode;
  className?: string;
  width?: "default" | "narrow" | "wide";
  fillViewport?: boolean;
};

const widthClass = {
  default: "max-w-6xl",
  narrow: "max-w-3xl",
  wide: "max-w-7xl",
};

export function PageShell({ children, className, width = "default", fillViewport = false }: PageShellProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full",
        widthClass[width],
        fillViewport
          ? "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
          : "min-h-0 flex-1 space-y-4 overflow-y-auto pb-6 hop-scrollbar-hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ScrollPanel({
  children,
  className,
  title,
  trailing,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  trailing?: ReactNode;
}) {
  return (
    <div className={cn("hop-ticket flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      {title || trailing ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hop-ink/10 px-4 py-2.5">
          {title ? <h2 className={hop.text.sectionTitle}>{title}</h2> : <span />}
          {trailing}
        </div>
      ) : null}
      <div className="hop-scrollbar-hidden min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4">{children}</div>
    </div>
  );
}

type PageHeaderProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  /** Back navigation — always rendered on the left, above the title. */
  back?: ReactNode;
  className?: string;
};

export function PageHeader({ title, description, action, back, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-3 pb-1", className)}>
      <div className="min-w-0">
        {back ? <div className="-ml-2 mb-1.5">{back}</div> : null}
        <h1 className={hop.text.pageTitle}>{title}</h1>
        {description ? <p className="mt-1.5 text-sm text-hop-slate">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="hop-ticket p-3">
      <div className="flex items-start justify-between gap-2">
        <p className={hop.text.caption}>{label}</p>
        {icon ? <div className="text-hop-slate">{icon}</div> : null}
      </div>
      <p className="mt-2 font-display text-2xl font-extrabold tabular-nums tracking-tight text-hop-ink">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-hop-slate">{hint}</p> : null}
    </div>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-px bg-hop-ink/10 sm:grid-cols-2 lg:grid-cols-4", className)}>{children}</div>;
}

export function Section({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-2">
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          {title ? <h2 className={hop.text.sectionTitle}>{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function SurfaceCard({
  children,
  className,
  title,
  description,
  action,
  padding = true,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  description?: string;
  action?: ReactNode;
  padding?: boolean;
}) {
  return (
    <div className={cn("hop-ticket", className)}>
      {(title || description || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-hop-ink/10 px-4 py-2.5">
          <div className="min-w-0 space-y-0.5">
            {title ? <h3 className={hop.text.sectionTitle}>{title}</h3> : null}
            {description ? <p className={hop.text.caption}>{description}</p> : null}
          </div>
          {action}
        </div>
      )}
      <div className={cn(padding && "p-4")}>{children}</div>
    </div>
  );
}

export function EmptyState({ message, actionLabel, onAction }: { message: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center border border-dashed border-hop-ink/20 py-10 text-center">
      <p className={hop.text.muted}>{message}</p>
      {actionLabel && onAction ? (
        <Button variant="outline" size="sm" className="mt-3" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
