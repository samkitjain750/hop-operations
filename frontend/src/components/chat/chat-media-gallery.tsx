import { useMemo, useState } from "react";
import { ChatMessageAttachment } from "@/components/chat/chat-message-attachment";
import { ChatVoicePlayer } from "@/components/chat/chat-voice-player";
import { attachmentKind, chatAttachmentUrl, type ChatAttachment } from "@/lib/chat/media";
import { formatDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type GalleryMediaItem = ChatAttachment & {
  messageId: string;
  messageType?: string;
  createdAt: string;
};

type ChatMediaGalleryProps = {
  items: GalleryMediaItem[];
  className?: string;
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "image", label: "Photos" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audio" },
  { id: "file", label: "Files" },
] as const;

function itemKind(item: GalleryMediaItem) {
  return attachmentKind(item.mimeType, item.messageType);
}

export function ChatMediaGallery({ items, className }: ChatMediaGalleryProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");

  const filtered = useMemo(() => {
    if (filter === "all") return items;
    return items.filter((item) => {
      const kind = itemKind(item);
      if (filter === "file") return kind === "file" || kind === "pdf";
      if (filter === "image") return kind === "image" || kind === "gif";
      return kind === filter;
    });
  }, [items, filter]);

  const visual = filtered.filter((item) => {
    const kind = itemKind(item);
    return kind === "image" || kind === "gif" || kind === "video";
  });
  const audio = filtered.filter((item) => itemKind(item) === "audio");
  const files = filtered.filter((item) => {
    const kind = itemKind(item);
    return kind === "file" || kind === "pdf";
  });

  if (!items.length) {
    return <p className={cn("text-sm text-hop-slate", className)}>No media in this conversation yet.</p>;
  }

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-sm font-medium transition-colors",
              filter === f.id
                ? "border-hop-forest bg-hop-forest text-white"
                : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visual.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {visual.map((item) => (
            <div
              key={`${item.messageId}-${item.id}`}
              className="aspect-square overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-paper"
            >
              <ChatMessageAttachment
                attachment={item}
                messageType={item.messageType}
                className="h-full w-full [&_button]:h-full [&_button]:w-full [&_img]:h-full [&_img]:max-h-none [&_img]:w-full [&_img]:rounded-none [&_img]:object-cover [&_video]:h-full [&_video]:max-h-none [&_video]:w-full [&_video]:rounded-none [&_video]:object-cover"
              />
            </div>
          ))}
        </div>
      ) : null}

      {audio.length ? (
        <div className="space-y-2">
          {audio.map((item) => (
            <div
              key={`${item.messageId}-${item.id}`}
              className="max-w-sm rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-3"
            >
              <p className="mb-2 text-xs text-hop-slate">{formatDate(item.createdAt)}</p>
              <ChatVoicePlayer src={chatAttachmentUrl(item)} />
            </div>
          ))}
        </div>
      ) : null}

      {files.length ? (
        <div className="space-y-2">
          {files.map((item) => (
            <ChatMessageAttachment key={`${item.messageId}-${item.id}`} attachment={item} messageType={item.messageType} />
          ))}
        </div>
      ) : null}

      {!filtered.length ? <p className="py-10 text-center text-sm text-hop-slate">No items in this filter.</p> : null}
    </div>
  );
}
