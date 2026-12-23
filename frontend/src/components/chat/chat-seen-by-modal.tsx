import { CheckCheck, Eye } from "lucide-react";
import { formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { apiUrl } from "@/lib/api";
import { ChatModal } from "@/components/chat/chat-modal";
import { initials } from "@/lib/ui-helpers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export type SeenByRecipient = {
  userId: string;
  fullName: string;
  email: string;
  avatarPath?: string | null;
  deliveredAt: string | null;
  seenAt: string | null;
};

type ChatSeenByModalProps = {
  open: boolean;
  loading?: boolean;
  recipients: SeenByRecipient[];
  seenCount: number;
  deliveredCount: number;
  onClose: () => void;
};

function RecipientRow({
  recipient,
  time,
  timeClassName,
  dimmed,
}: {
  recipient: SeenByRecipient;
  time: string;
  timeClassName?: string;
  dimmed?: boolean;
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-2.5 rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-2.5",
        dimmed && "opacity-70",
      )}
    >
      <Avatar size="sm" className="shrink-0">
        {recipient.avatarPath ? (
          <AvatarImage src={apiUrl(`/api/profile/avatar/${recipient.avatarPath}`)} alt={recipient.fullName} />
        ) : null}
        <AvatarFallback className="text-xs">{initials(recipient.fullName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-hop-ink">{recipient.fullName}</p>
        <p className="truncate text-xs text-hop-slate">{recipient.email}</p>
      </div>
      <span className={cn("shrink-0 text-xs tabular-nums", timeClassName)}>{time}</span>
    </li>
  );
}

export function ChatSeenByModal({
  open,
  loading,
  recipients,
  seenCount,
  deliveredCount,
  onClose,
}: ChatSeenByModalProps) {
  const seen = recipients.filter((r) => r.seenAt);
  const delivered = recipients.filter((r) => r.deliveredAt && !r.seenAt);
  const pending = recipients.filter((r) => !r.deliveredAt && !r.seenAt);

  return (
    <ChatModal
      open={open}
      onClose={onClose}
      title="Seen by"
      description={`${seenCount} read · ${deliveredCount} delivered`}
      icon={<Eye className="h-4 w-4" aria-hidden />}
      className="max-w-md sm:max-w-md"
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {loading ? (
          <p className="py-8 text-center text-sm text-hop-slate">Loading read receipts…</p>
        ) : (
          <div className="space-y-4">
            {seen.length > 0 ? (
              <section>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-hop-forest">
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                  Read by {seen.length}
                </p>
                <ul className="space-y-1">
                  {seen.map((r) => (
                    <RecipientRow
                      key={r.userId}
                      recipient={r}
                      time={r.seenAt ? formatTime(r.seenAt) : "—"}
                      timeClassName="text-hop-forest"
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            {delivered.length > 0 ? (
              <section>
                <p className="mb-2 text-xs font-medium text-hop-slate">Delivered · {delivered.length}</p>
                <ul className="space-y-1">
                  {delivered.map((r) => (
                    <RecipientRow
                      key={r.userId}
                      recipient={r}
                      time={r.deliveredAt ? formatTime(r.deliveredAt) : "—"}
                      timeClassName="text-hop-slate"
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            {pending.length > 0 ? (
              <section>
                <p className="mb-2 text-xs font-medium text-hop-slate">Pending · {pending.length}</p>
                <ul className="space-y-1">
                  {pending.map((r) => (
                    <RecipientRow key={r.userId} recipient={r} time="—" timeClassName="text-hop-slate" dimmed />
                  ))}
                </ul>
              </section>
            ) : null}

            {recipients.length === 0 ? (
              <p className="py-6 text-center text-sm text-hop-slate">No read receipts yet.</p>
            ) : null}
          </div>
        )}
      </div>
    </ChatModal>
  );
}
