import { initials } from "@/lib/ui-helpers";
import { Info, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { apiUrl } from "@/lib/api";
import { formatDateTime, formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type MessageInfoPayload = {
  message: {
    id: string;
    body: string;
    messageType: string;
    senderId: string;
    senderName: string;
    createdAt: string;
    editedAt: string | null;
    deletedAt: string | null;
    isPinned: boolean;
  };
  receiptStatus: { recipientCount: number; deliveredCount: number; seenCount: number };
  recipients: Array<{
    userId: string;
    fullName: string;
    email: string;
    avatarPath?: string | null;
    deliveredAt: string | null;
    seenAt: string | null;
    lastReadAt: string | null;
    memberRole: "MEMBER" | "ADMIN" | "OWNER";
  }>;
};

type ChatMessageInfoPanelProps = {
  loading: boolean;
  info: MessageInfoPayload | null;
};

export function ChatMessageInfoPanel({ loading, info }: ChatMessageInfoPanelProps) {
  return (
    <div className="hop-scrollbar-premium min-h-0 flex-1 overflow-y-auto hop-chat-wallpaper">
      <div className="mx-auto w-full max-w-xl space-y-4 p-4 pb-8 pt-2 sm:p-6">
        <div className="flex items-center gap-2 px-1">
          <Info className="h-4 w-4 text-hop-forest" />
          <p className="text-sm text-hop-slate">Delivery and read receipts for this message</p>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-hop-slate">
            <Loader2 className="mb-3 h-5 w-5 animate-spin" aria-hidden />
            <p className="text-sm">Loading message info…</p>
          </div>
        ) : !info ? (
          <div className="rounded-xl border border-dashed border-hop-ink/10 bg-hop-paper py-16 text-center">
            <p className="text-sm text-hop-slate">Could not load message info.</p>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-hop-ink/10 bg-hop-paper p-4">
              <p className="text-xs font-medium text-hop-slate">Message</p>
              <div className="mt-3 space-y-1.5 text-[13px] text-hop-ink">
                <p>
                  <span className="text-hop-slate">Sent:</span> {formatDateTime(info.message.createdAt)}
                </p>
                {info.message.editedAt ? (
                  <p>
                    <span className="text-hop-slate">Edited:</span> {formatDateTime(info.message.editedAt)}
                  </p>
                ) : null}
                {info.message.deletedAt ? (
                  <p>
                    <span className="text-hop-slate">Deleted:</span> {formatDateTime(info.message.deletedAt)}
                  </p>
                ) : null}
                <p>
                  <span className="text-hop-slate">Sender:</span> {info.message.senderName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  { label: "Recipients", value: info.receiptStatus.recipientCount },
                  { label: "Delivered", value: info.receiptStatus.deliveredCount },
                  { label: "Seen", value: info.receiptStatus.seenCount },
                ] as const
              ).map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-3 text-center"
                >
                  <p className="text-xs text-hop-slate">{stat.label}</p>
                  <p className="mt-1 text-lg font-semibold text-hop-ink">{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="px-1 text-xs font-medium text-hop-slate">Recipients</p>
              {info.recipients.map((r) => {
                const state = r.seenAt ? "seen" : r.deliveredAt ? "delivered" : "pending";
                return (
                  <div
                    key={r.userId}
                    className="flex items-center gap-3 rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-3 transition hover:border-hop-forest/20 hover:bg-hop-forest/[0.04]"
                  >
                    <Avatar size="sm" className="shrink-0">
                      {r.avatarPath ? (
                        <AvatarImage src={apiUrl(`/api/profile/avatar/${r.avatarPath}`)} alt={r.fullName} />
                      ) : null}
                      <AvatarFallback className="text-xs">{initials(r.fullName)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-hop-ink">{r.fullName}</p>
                      <p className="truncate text-xs text-hop-slate">{r.email}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={cn(
                          "text-[12px] font-medium capitalize",
                          state === "seen" ? "text-hop-forest" : "text-hop-slate",
                        )}
                      >
                        {state}
                      </p>
                      <p className="text-xs text-hop-slate">
                        {r.seenAt ? formatTime(r.seenAt) : r.deliveredAt ? formatTime(r.deliveredAt) : "—"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
