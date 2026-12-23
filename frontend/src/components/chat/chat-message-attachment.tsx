import { useState } from "react";
import { FileText, Download, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  attachmentKind,
  chatAttachmentUrl,
  formatFileSize,
  type ChatAttachment,
} from "@/lib/chat/media";
import { ChatVoicePlayer } from "@/components/chat/chat-voice-player";
import { cn } from "@/lib/utils";

type ChatMessageAttachmentProps = {
  attachment: ChatAttachment;
  messageType?: string;
  mine?: boolean;
  className?: string;
};

export function ChatMessageAttachment({ attachment, messageType, mine, className }: ChatMessageAttachmentProps) {
  const [lightbox, setLightbox] = useState(false);
  const url = chatAttachmentUrl(attachment);
  const kind = attachmentKind(attachment.mimeType, messageType);

  if (kind === "image" || kind === "gif") {
    return (
      <>
        <button
          type="button"
          className={cn("relative block overflow-hidden rounded-xl", className)}
          onClick={() => setLightbox(true)}
        >
          <img
            src={url}
            alt={attachment.fileName}
            className="max-h-64 max-w-full rounded-xl object-cover transition hover:opacity-95"
            loading="lazy"
          />
          {kind === "gif" ? (
            <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-semibold text-white">
              GIF
            </span>
          ) : null}
        </button>
        <AnimatePresence>
          {lightbox ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
              onClick={() => setLightbox(false)}
            >
              <button
                type="button"
                className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                onClick={() => setLightbox(false)}
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
              <img
                src={url}
                alt={attachment.fileName}
                className="max-h-[90vh] max-w-full rounded-lg object-contain"
                onClick={(e) => e.stopPropagation()}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </>
    );
  }

  if (kind === "video") {
    return (
      <video
        src={url}
        controls
        className={cn("max-h-64 max-w-full rounded-xl bg-hop-paper", className)}
        preload="metadata"
      >
        <track kind="captions" />
      </video>
    );
  }

  if (kind === "audio") {
    return <ChatVoicePlayer src={url} mine={mine} className={className} />;
  }

  return (
    <div className={cn("space-y-2", className)}>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        download={attachment.fileName}
        className={cn(
          "flex items-center gap-3 rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-2.5 transition hover:bg-hop-paper",
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-hop-mint/40 text-hop-forest">
          {kind === "pdf" ? <FileText className="h-5 w-5" /> : <Download className="h-5 w-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{attachment.fileName}</span>
          <span className="text-xs text-hop-slate">
            {kind === "pdf" ? "PDF" : attachment.mimeType.split("/")[1] ?? "File"}
            {formatFileSize(attachment.sizeBytes) ? ` · ${formatFileSize(attachment.sizeBytes)}` : ""}
          </span>
        </span>
      </a>
      {attachment.googleFileId ? (
        <div className="flex flex-wrap gap-2 pl-1">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-hop-mint/40 px-2 py-1 text-xs font-medium text-hop-forest hover:bg-hop-mint/60"
          >
            Preview
          </a>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            download
            className="rounded-md bg-hop-paper px-2 py-1 text-xs font-medium text-hop-slate hover:bg-hop-mint/30"
          >
            Download
          </a>
          <a
            href={`https://drive.google.com/file/d/${attachment.googleFileId}/view`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-hop-paper px-2 py-1 text-xs font-medium text-hop-slate hover:bg-hop-mint/30"
          >
            Open in Drive
          </a>
        </div>
      ) : null}
    </div>
  );
}
