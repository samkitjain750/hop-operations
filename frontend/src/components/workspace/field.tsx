import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { hop } from "@/lib/design-tokens";

/** Label + control wrapper used by create dialogs and workspace forms. */
export function Field({
  label,
  htmlFor,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className={hop.text.label}>
        {label}
        {required ? <span className="text-hop-press"> *</span> : null}
      </label>
      {children}
      {hint ? <p className="text-xs text-hop-slate">{hint}</p> : null}
    </div>
  );
}

/** Disclosure for optional fields in create dialogs. */
export function MoreOptions({ children, label = "More options" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-hop-ink/10 pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-hop-forest hover:underline"
      >
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        {label}
      </button>
      {open ? <div className="mt-4 space-y-4">{children}</div> : null}
    </div>
  );
}
