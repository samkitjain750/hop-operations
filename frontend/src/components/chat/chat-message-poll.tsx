import { ChatModal } from "@/components/chat/chat-modal";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type PollOption = { id: string; text: string };
type PollVoteBreakdown = {
  pollId: string;
  question: string;
  totalVotes: number;
  options: Array<{
    id: string;
    text: string;
    voters: Array<{ userId: string; fullName: string; avatarPath: string | null }>;
  }>;
};

export function ChatMessagePoll({
  messageId,
  metadata,
  meId,
  mine,
  onUpdated,
}: {
  messageId: string;
  metadata: Record<string, unknown>;
  meId: string;
  mine: boolean;
  onUpdated?: () => void;
}) {
  const question = typeof metadata.question === "string" ? metadata.question : "Poll";
  const options = (Array.isArray(metadata.options) ? metadata.options : []) as PollOption[];
  const votes =
    metadata.votes && typeof metadata.votes === "object" && !Array.isArray(metadata.votes)
      ? (metadata.votes as Record<string, string>)
      : {};
  const myVote = votes[meId];
  const totalVotes = Object.keys(votes).length;
  const [votesOpen, setVotesOpen] = useState(false);
  const [votesLoading, setVotesLoading] = useState(false);
  const [breakdown, setBreakdown] = useState<PollVoteBreakdown | null>(null);

  async function vote(optionId: string) {
    const res = await apiFetch(`/api/chat/messages/${messageId}/poll/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ optionId }),
    });
    const body = await res.json();
    if (body.success) onUpdated?.();
    else toast.error(body.message ?? "Vote failed");
  }

  async function openVotes() {
    setVotesOpen(true);
    setVotesLoading(true);
    const res = await apiFetch(`/api/chat/messages/${messageId}/poll/votes`, { credentials: "include" });
    const body = await res.json();
    setVotesLoading(false);
    if (body.success && body.data) {
      setBreakdown(body.data as PollVoteBreakdown);
      return;
    }
    toast.error(body.message ?? "Could not load votes");
  }

  return (
    <div
      className={cn(
        "w-full min-w-0 rounded-xl border px-3 py-3",
        mine ? "border-white/20 bg-white/10" : "border-hop-ink/10 bg-hop-paper",
      )}
    >
      <p className={cn("text-sm font-semibold", mine ? "text-white" : "text-hop-ink")}>{question}</p>
      <p className={cn("mt-0.5 text-xs", mine ? "text-white/75" : "text-hop-slate")}>
        {totalVotes} vote{totalVotes === 1 ? "" : "s"}
      </p>
      <ul className="mt-3 space-y-1.5">
        {options.map((opt) => {
          const count = Object.values(votes).filter((v) => v === opt.id).length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myVote === opt.id;
          return (
            <li key={opt.id}>
              <button
                type="button"
                onClick={() => void vote(opt.id)}
                className={cn(
                  "relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-sm transition",
                  selected
                    ? "border-hop-forest/40 bg-hop-mint/25 text-hop-forest"
                    : mine
                      ? "border-white/20 bg-white/10 text-white hover:bg-white/15"
                      : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30 hover:bg-hop-mint/15",
                )}
              >
                {totalVotes > 0 ? (
                  <span
                    className={cn("absolute inset-y-0 left-0 transition-all", mine ? "bg-white/15" : "bg-hop-forest/15")}
                    style={{ width: `${pct}%` }}
                  />
                ) : null}
                <span className="relative flex items-center justify-between gap-2">
                  <span>{opt.text}</span>
                  <span className={cn("text-xs", mine && !selected ? "text-white/75" : "text-hop-slate")}>
                    {totalVotes > 0 ? `${pct}%` : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => void openVotes()}
        className={cn(
          "mt-3 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
          mine
            ? "border-white/20 bg-white/10 text-white hover:bg-white/15"
            : "border-hop-ink/10 bg-hop-white text-hop-ink hover:bg-hop-paper",
        )}
      >
        View votes
      </button>
      <ChatModal
        open={votesOpen}
        onClose={() => setVotesOpen(false)}
        title={breakdown?.question ?? question}
        description={`${breakdown?.totalVotes ?? totalVotes} vote${(breakdown?.totalVotes ?? totalVotes) === 1 ? "" : "s"}`}
        className="max-w-md sm:max-w-md"
      >
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5">
          {votesLoading ? <p className="text-sm text-hop-slate">Loading votes…</p> : null}
          {!votesLoading &&
            (breakdown?.options ?? []).map((opt) => (
              <div key={opt.id} className="rounded-xl border border-hop-ink/10 bg-hop-paper p-3">
                <p className="text-xs font-medium text-hop-ink">
                  {opt.text} <span className="text-hop-slate">({opt.voters.length})</span>
                </p>
                {opt.voters.length ? (
                  <div className="mt-1 space-y-1">
                    {opt.voters.map((voter) => (
                      <p key={voter.userId} className="text-xs text-hop-slate">
                        {voter.fullName}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-hop-slate">No votes</p>
                )}
              </div>
            ))}
        </div>
      </ChatModal>
    </div>
  );
}
