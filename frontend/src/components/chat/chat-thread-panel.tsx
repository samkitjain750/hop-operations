import type { LegacyRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, CheckCheck, ChevronDown, Copy, ListTodo, MessagesSquare, Pin, Star, Trash2, X } from "lucide-react";
import { ChatMessageBody } from "@/components/chat/chat-message-body";
import { ChatMessageReactions } from "@/components/chat/chat-message-reactions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { renderMessageWithMentions } from "@/lib/chat/mentions";
import { formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type ThreadChatMessage = {
  id: string;
  senderId: string;
  body: string;
  messageType: string;
  replyToId: string | null;
  replyTo: { id: string; body: string; senderFullName: string } | null;
  editedAt: string | null;
  isPinned: boolean;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  sender: { fullName: string };
  reactions: Array<{ userId: string; emoji: string; fullName?: string }>;
  attachments: Array<{ id: string; fileName: string; storagePath: string; mimeType: string; sizeBytes?: number }>;
  receiptStatus?: { recipientCount: number; deliveredCount: number; seenCount: number };
  isStarred?: boolean;
  conversationId?: string | null;
};

type ChatThreadPanelProps = {
  open: boolean;
  messages: ThreadChatMessage[];
  meId: string;
  showSenderNames: boolean;
  onClose: () => void;
  getTick: (msg: ThreadChatMessage) => "sent" | "delivered" | "seen";
  onJumpToQuotedMessage: (messageId: string) => void;
  onReplyQuote: (replyTo: { id: string; body: string; senderFullName: string }) => void;
  onCopy: (text: string) => void;
  onForward: (msg: ThreadChatMessage) => void;
  onStar: (msg: ThreadChatMessage) => void;
  onEdit: (msg: ThreadChatMessage) => void;
  onPin: (msg: ThreadChatMessage) => void;
  onDelete: (msgId: string) => void;
  onToggleReaction: (msgId: string, emoji: string) => void;
  endRef?: React.RefObject<HTMLDivElement | null>;
  highlightMessageId?: string | null;
  onOpenTask?: (taskId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onPollUpdated?: () => void;
  onCreateTaskFromMessage?: (msg: ThreadChatMessage) => void;
  allowCreateTask?: boolean;
};

export function ChatThreadPanel({
  open,
  messages,
  meId,
  showSenderNames,
  onClose,
  getTick,
  onJumpToQuotedMessage,
  onReplyQuote,
  onCopy,
  onForward,
  onStar,
  onEdit,
  onPin,
  onDelete,
  onToggleReaction,
  endRef,
  highlightMessageId,
  onOpenTask,
  onOpenProject,
  onPollUpdated,
  onCreateTaskFromMessage,
  allowCreateTask,
}: ChatThreadPanelProps) {
  const root = messages[0];
  if (!open || !root) return null;

  return (
    <aside className="flex h-full w-full max-w-full flex-col border-l border-chat-border bg-chat-shell shadow-xl lg:max-w-sm">
      <div className="flex items-center justify-between border-b border-chat-border bg-chat-panel px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <MessagesSquare className="h-4 w-4 shrink-0 text-hop-forest" />
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-chat-fg">Thread</p>
            <p className="truncate text-[12px] text-chat-muted">{root.sender.fullName}</p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close thread" className="text-chat-icon hover:bg-chat-hover">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="border-b border-chat-border bg-chat-shell px-4 py-3">
        <p className="line-clamp-4 whitespace-pre-wrap text-sm text-chat-fg">{renderMessageWithMentions(root.body)}</p>
      </div>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 py-2">
        <p className="px-2 text-xs font-medium text-chat-muted">
          {messages.length > 1 ? `${messages.length - 1} repl${messages.length === 2 ? "y" : "ies"}` : "No replies yet"}
        </p>
        <AnimatePresence>
          {messages.slice(1).map((msg) => {
            const mine = msg.senderId === meId;
            const meta = msg.metadata ?? {};
            return (
              <motion.div
                key={msg.id}
                id={`chat-msg-${msg.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn("flex scroll-mt-24", mine ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "group relative max-w-[95%] rounded-lg px-2.5 py-1.5 shadow-sm sm:max-w-[90%]",
                    mine
                      ? "rounded-br-sm border border-hop-forest/25 bg-chat-bubble-out text-chat-bubble-out-fg"
                      : "rounded-bl-sm border border-chat-border bg-chat-bubble-in text-chat-bubble-in-fg",
                    msg.isPinned && "ring-1 ring-amber-400/50",
                    highlightMessageId === msg.id && "ring-2 ring-hop-forest ring-offset-2 ring-offset-chat-shell",
                  )}
                >
                  <div className="absolute right-1 top-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Message actions"
                            className={cn(
                              "h-7 w-7 p-0",
                              mine ? "text-chat-fg/80 hover:bg-white/10 hover:text-chat-fg" : "text-chat-icon hover:bg-chat-hover hover:text-chat-fg",
                            )}
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end" className="w-44 border-chat-border bg-chat-elevated text-chat-fg">
                        <DropdownMenuItem
                          onClick={() =>
                            onReplyQuote({
                              id: msg.id,
                              body: msg.body,
                              senderFullName: msg.sender.fullName,
                            })
                          }
                        >
                          Reply
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void onCopy(msg.body)}>
                          <Copy className="h-4 w-4" />
                          Copy
                        </DropdownMenuItem>
                        {allowCreateTask && onCreateTaskFromMessage && msg.messageType !== "SYSTEM" && msg.messageType !== "TASK_CARD" && typeof meta.convertedToTaskId !== "string" ? (
                          <DropdownMenuItem onClick={() => onCreateTaskFromMessage(msg)}>
                            <ListTodo className="h-4 w-4" />
                            Create task
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem onClick={() => onForward(msg)}>Forward</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void onStar(msg)}>
                          <Star className={cn("h-4 w-4", msg.isStarred && "fill-amber-300 text-amber-300")} />
                          {msg.isStarred ? "Unstar" : "Star"}
                        </DropdownMenuItem>
                        {mine ? (
                          <>
                            <DropdownMenuItem onClick={() => onEdit(msg)}>Edit</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void onPin(msg)}>
                              <Pin className="h-4 w-4" />
                              {msg.isPinned ? "Unpin" : "Pin"}
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={() => void onDelete(msg.id)}>
                              <Trash2 className="h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {!mine && showSenderNames ? <p className="text-xs font-medium text-hop-forest">{msg.sender.fullName}</p> : null}
                  {msg.isStarred ? <Star className="absolute left-2 top-2 h-3 w-3 fill-amber-300 text-amber-300" aria-label="Starred" /> : null}
                  {typeof meta.convertedToTaskId === "string" && meta.convertedToTaskId && onOpenTask ? (
                    <button
                      type="button"
                      onClick={() => onOpenTask(meta.convertedToTaskId as string)}
                      className={cn(
                        "mb-2 flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition",
                        mine ? "border-white/20 bg-white/10 text-white hover:bg-white/15" : "border-hop-forest/35 bg-chat-shell text-hop-forest hover:bg-chat-panel",
                      )}
                    >
                      <ListTodo className="h-3.5 w-3.5" />
                      Open linked task
                    </button>
                  ) : null}
                  {msg.replyTo ? (
                    <button
                      type="button"
                      className="mb-2 w-full rounded-lg border border-chat-border bg-chat-shell px-2 py-1.5 text-left transition hover:bg-chat-panel"
                      onClick={() => onJumpToQuotedMessage(msg.replyTo!.id)}
                      title="Jump to quoted message"
                    >
                      <div className="text-xs opacity-80">{msg.replyTo.senderFullName}</div>
                      <div className="line-clamp-2 text-xs text-chat-fg">{renderMessageWithMentions(msg.replyTo.body, { onDark: mine })}</div>
                    </button>
                  ) : null}
                  <ChatMessageBody
                    messageType={msg.messageType}
                    metadata={meta}
                    body={msg.body}
                    attachments={msg.attachments}
                    mine={mine}
                    meId={meId}
                    messageId={msg.id}
                    renderText={(text) => renderMessageWithMentions(text, { onDark: mine })}
                    onOpenTask={onOpenTask ?? (() => {})}
                    onOpenProject={onOpenProject ?? (() => {})}
                    onPollUpdated={onPollUpdated}
                  />
                  <ChatMessageReactions messageId={msg.id} reactions={msg.reactions} meId={meId} onToggle={onToggleReaction} />
                    <div className={cn("mt-1 flex items-center gap-2", mine ? "justify-end" : "justify-start")}>
                    <span className={cn("text-xs", mine ? "text-white/80" : "text-hop-slate")}>{formatTime(msg.createdAt)}</span>
                    {msg.editedAt ? <span className={cn("text-xs", mine ? "text-white/70" : "text-hop-slate")}>edited</span> : null}
                    {mine ? (
                      getTick(msg) === "sent" ? (
                        <Check className="h-3 w-3 text-white/80" />
                      ) : getTick(msg) === "delivered" ? (
                        <CheckCheck className="h-3 w-3 text-white/80" />
                      ) : (
                        <CheckCheck className="h-3 w-3 text-hop-mint" />
                      )
                    ) : null}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        <div ref={endRef as LegacyRef<HTMLDivElement>} />
      </div>
    </aside>
  );
}
