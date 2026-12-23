import type { ReactNode } from "react";
import { ChatMessageAttachment } from "@/components/chat/chat-message-attachment";
import { ChatMessagePoll } from "@/components/chat/chat-message-poll";
import { ChatMessageProjectCard } from "@/components/chat/chat-message-project-card";
import { ChatMessageReminderCard } from "@/components/chat/chat-message-reminder-card";
import { ChatMessageSticker } from "@/components/chat/chat-message-sticker";
import { ChatMessageTaskCard } from "@/components/chat/chat-message-task-card";
import { cn } from "@/lib/utils";

type Attachment = {
  id: string;
  fileName: string;
  storagePath: string;
  mimeType: string;
  sizeBytes?: number;
};

export function ChatMessageBody({
  messageType,
  metadata,
  body,
  attachments,
  mine,
  meId,
  messageId,
  renderText,
  onOpenTask,
  onOpenProject,
  onPollUpdated,
}: {
  messageType: string;
  metadata: Record<string, unknown>;
  body: string;
  attachments: Attachment[];
  mine: boolean;
  meId: string;
  messageId: string;
  renderText: (text: string) => ReactNode;
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
  onPollUpdated?: () => void;
}) {
  if (messageType === "TASK_CARD") {
    return <ChatMessageTaskCard metadata={metadata} mine={mine} onOpenTask={onOpenTask} />;
  }
  if (messageType === "PROJECT_CARD") {
    return <ChatMessageProjectCard metadata={metadata} mine={mine} onOpenProject={onOpenProject} />;
  }
  if (messageType === "REMINDER_CARD") {
    return <ChatMessageReminderCard metadata={metadata} mine={mine} />;
  }
  if (messageType === "POLL") {
    return (
      <ChatMessagePoll
        messageId={messageId}
        metadata={metadata}
        meId={meId}
        mine={mine}
        onUpdated={onPollUpdated}
      />
    );
  }
  if (messageType === "STICKER") {
    return <ChatMessageSticker metadata={metadata} />;
  }
  if (attachments[0]) {
    const isVoice = messageType === "VOICE" || attachments[0].mimeType.startsWith("audio/");
    return (
      <div className={cn("space-y-2", isVoice && "space-y-0")}>
        <ChatMessageAttachment attachment={attachments[0]} messageType={messageType} mine={mine} />
        {body && messageType === "TEXT" && !body.startsWith("📎") ? (
          <p className="whitespace-pre-wrap text-sm">{renderText(body)}</p>
        ) : null}
      </div>
    );
  }
  return <p className="whitespace-pre-wrap text-sm">{renderText(body)}</p>;
}
