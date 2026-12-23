import { Forward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ForwardTarget = {
  id: string;
  label: string;
  type: string;
};

type ChatForwardDialogProps = {
  open: boolean;
  targets: ForwardTarget[];
  onClose: () => void;
  onSelect: (conversationId: string) => void;
};

function typeLabel(type: string) {
  const t = type.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function ChatForwardDialog({ open, targets, onClose, onSelect }: ChatForwardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-w-md rounded-2xl border border-hop-ink/10 bg-hop-white p-4 text-hop-ink shadow-xl ring-0 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-hop-ink">
            <Forward className="h-4 w-4 text-hop-forest" aria-hidden />
            Forward message
          </DialogTitle>
        </DialogHeader>
        {targets.length === 0 ? (
          <p className="py-4 text-center text-sm text-hop-slate">No conversations to forward to.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {targets.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm text-hop-ink transition hover:bg-hop-mint/25"
                  onClick={() => onSelect(t.id)}
                >
                  <span className="truncate">{t.label}</span>
                  <span className="text-xs text-hop-slate">{typeLabel(t.type)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Button type="button" variant="ghost" className="w-full" onClick={onClose}>
          Cancel
        </Button>
      </DialogContent>
    </Dialog>
  );
}
