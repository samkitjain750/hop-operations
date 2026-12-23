import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type ChatModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** Shared chat dialog: one panel style (bg-hop-white, rounded-2xl, hop-ink/10 border) with a header + close button. */
export function ChatModal({ open, onClose, title, description, icon, className, children }: ChatModalProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex max-h-[90vh] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border border-hop-ink/10 bg-hop-white p-0 text-hop-ink shadow-xl ring-0 sm:max-w-lg",
          className,
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hop-ink/10 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hop-mint/40 text-hop-forest">
                {icon}
              </span>
            ) : null}
            <div className="min-w-0">
              <DialogTitle className="truncate text-sm font-semibold leading-tight text-hop-ink">{title}</DialogTitle>
              {description ? (
                <DialogDescription className="mt-0.5 text-xs text-hop-slate">{description}</DialogDescription>
              ) : null}
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export const chatFieldLabel = "mb-1 block text-xs font-medium text-hop-slate";
export const chatFieldControl =
  "h-9 w-full rounded-lg border border-hop-ink/12 bg-hop-white px-2.5 text-sm text-hop-ink focus-visible:border-hop-forest focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-hop-forest/25";
