import { Ban } from "lucide-react";
import { cn } from "@/lib/utils";

type ChatDeletedMessageProps = {
  mine: boolean;
  className?: string;
};

export function ChatDeletedMessage({ mine, className }: ChatDeletedMessageProps) {
  return (
    <div className={cn("flex items-center gap-2 py-0.5", className)}>
      <span
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
          mine ? "bg-hop-forest/10" : "bg-hop-paper",
        )}
      >
        <Ban className="h-3 w-3 text-hop-slate" strokeWidth={2.25} />
      </span>
      <p className="text-[13px] italic leading-snug text-hop-slate">
        {mine ? "You deleted this message" : "This message was deleted"}
      </p>
    </div>
  );
}

/** Fixed-size ghost bubble for deleted messages (uniform width/height). */
export function deletedMessageBubbleClass(mine: boolean) {
  return cn(
    "flex w-[13.5rem] max-w-full min-h-[2.75rem] flex-col justify-center rounded-2xl",
    mine
      ? "rounded-br-md border border-hop-ink/10 bg-hop-paper text-hop-slate shadow-none"
      : "rounded-bl-md border border-hop-ink/10 bg-hop-white text-hop-slate shadow-sm",
  );
}
