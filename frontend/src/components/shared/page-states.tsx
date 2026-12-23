import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hop } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

/** One loading pattern for pages and panels. */
export function LoadingState({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex items-center justify-center gap-2 py-10 text-sm text-hop-slate", className)}
    >
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

/** One error pattern: names the problem and offers a retry. */
export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-center justify-center gap-3 py-10 text-center", className)}
    >
      <p className="text-sm text-rose-800">{message}</p>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** One empty pattern for lists inside cards. */
export function EmptyRows({ message, className }: { message: string; className?: string }) {
  return <p className={cn(hop.text.muted, "px-4 py-8 text-center", className)}>{message}</p>;
}
