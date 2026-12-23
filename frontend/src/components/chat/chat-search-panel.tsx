import { initials } from "@/lib/ui-helpers";
import { FileText, Hash, Image, Loader2, MessageSquare, User, Users } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { attachmentKind } from "@/lib/chat/media";
import type { ChatSearchResults } from "@/lib/chat/search-types";
import { formatConversationTime } from "@/lib/chat/conversation-list";
type ChatSearchPanelProps = {
  query: string;
  loading: boolean;
  results: ChatSearchResults | null;
  onOpenMessage: (conversationId: string, messageId: string, threadRootId?: string | null) => void;
  onOpenMedia: (conversationId: string, messageId: string) => void;
  onOpenPerson: (userId: string) => void;
  onOpenChannel: (conversationId: string) => void;
};

function Section({
  title,
  icon: Icon,
  children,
  empty,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  empty?: boolean;
}) {
  if (empty) return null;
  return (
    <section className="mb-4">
      <p className="mb-1.5 flex items-center gap-1.5 px-2 text-xs font-medium text-hop-slate">
        <Icon className="h-3 w-3" />
        {title}
      </p>
      <ul className="space-y-0.5">{children}</ul>
    </section>
  );
}

function ResultButton({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full flex-col rounded-xl px-3 py-2.5 text-left transition hover:bg-hop-paper"
      >
        {children}
      </button>
    </li>
  );
}

export function ChatSearchPanel({
  query,
  loading,
  results,
  onOpenMessage,
  onOpenMedia,
  onOpenPerson,
  onOpenChannel,
}: ChatSearchPanelProps) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-hop-slate">
        <Loader2 className="h-5 w-5 animate-spin text-hop-slate" aria-hidden />
        <p className="text-xs">Searching…</p>
      </div>
    );
  }

  if (!results) {
    return <p className="px-3 py-8 text-center text-xs text-hop-slate">Type at least 2 characters to search</p>;
  }

  const total =
    results.messages.length + results.media.length + results.people.length + results.channels.length;

  if (total === 0) {
    return (
      <p className="px-3 py-8 text-center text-xs text-hop-slate">
        No results for <span className="text-hop-forest">&ldquo;{query}&rdquo;</span>
      </p>
    );
  }

  return (
    <div className="pb-4">
      <Section title="Messages" icon={MessageSquare} empty={!results.messages.length}>
        {results.messages.map((m) => (
          <ResultButton
            key={m.id}
            onClick={() => onOpenMessage(m.conversationId, m.id, m.threadRootId)}
          >
            <span className="text-xs text-hop-forest">
              {m.conversationName} · {m.senderFullName}
            </span>
            <span className="mt-0.5 line-clamp-2 text-xs text-hop-ink">{m.snippet}</span>
            <span className="mt-1 text-xs text-hop-slate">{formatConversationTime(m.createdAt)}</span>
          </ResultButton>
        ))}
      </Section>

      <Section title="Files & media" icon={Image} empty={!results.media.length}>
        {results.media.map((item) => {
          const kind = attachmentKind(item.mimeType, item.messageType);
          return (
            <ResultButton
              key={item.attachmentId}
              onClick={() => onOpenMedia(item.conversationId, item.messageId)}
            >
              <span className="flex items-center gap-2">
                {kind === "image" ? (
                  <Image className="h-3.5 w-3.5 text-hop-forest" />
                ) : kind === "pdf" ? (
                  <FileText className="h-3.5 w-3.5 text-hop-forest" />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-hop-forest" />
                )}
                <span className="truncate text-xs text-hop-ink">{item.fileName}</span>
              </span>
              <span className="mt-0.5 text-xs text-hop-slate">
                {item.conversationName} · {formatConversationTime(item.createdAt)}
              </span>
            </ResultButton>
          );
        })}
      </Section>

      <Section title="People" icon={Users} empty={!results.people.length}>
        {results.people.map((p) => (
          <ResultButton key={p.id} onClick={() => onOpenPerson(p.id)}>
            <span className="flex items-center gap-2">
              <Avatar size="sm">
                <AvatarFallback className="text-xs">{initials(p.fullName)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-hop-ink">{p.fullName}</span>
                <span className="block truncate text-xs text-hop-slate">{p.email}</span>
              </span>
              {p.online ? <span className="h-2 w-2 rounded-full bg-hop-mint" /> : null}
            </span>
          </ResultButton>
        ))}
      </Section>

      <Section title="Channels & chats" icon={Hash} empty={!results.channels.length}>
        {results.channels.map((c) => (
          <ResultButton key={c.id} onClick={() => onOpenChannel(c.id)}>
            <span className="flex items-center gap-2">
              {c.type === "DM" ? (
                <User className="h-3.5 w-3.5 text-hop-forest" />
              ) : (
                <Hash className="h-3.5 w-3.5 text-hop-forest" />
              )}
              <span className="truncate text-xs font-medium text-hop-ink">{c.name}</span>
            </span>
            {c.description ? (
              <span className="mt-0.5 line-clamp-1 pl-5 text-xs text-hop-slate">{c.description}</span>
            ) : null}
          </ResultButton>
        ))}
      </Section>
    </div>
  );
}
