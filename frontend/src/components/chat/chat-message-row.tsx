import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Check,
  CheckCheck,
  CheckSquare,
  Copy,
  Info,
  ListTodo,
  MessagesSquare,
  MoreHorizontal,
  Pin,
  Reply,
  Send,
  Smile,
  Star,
  Trash2,
} from "lucide-react";
import { ChatMessageBody } from "@/components/chat/chat-message-body";
import { ChatDeletedMessage, deletedMessageBubbleClass } from "@/components/chat/chat-deleted-message";
import { ChatMessageReactions } from "@/components/chat/chat-message-reactions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type ChatMessageRowMessage = {
  id: string;
  senderId: string;
  body: string;
  messageType: string;
  editedAt: string | null;
  isPinned: boolean;
  isStarred?: boolean;
  createdAt: string;
  threadReplyCount?: number;
  replyTo: { id: string; body: string; senderFullName: string } | null;
  metadata: Record<string, unknown> | null;
  sender: { fullName: string; avatarPath?: string | null };
  reactions: Array<{ userId: string; emoji: string; fullName?: string }>;
  attachments: Array<{ id: string; fileName: string; storagePath: string; mimeType: string; sizeBytes?: number }>;
  receiptStatus?: { recipientCount: number; deliveredCount: number; seenCount: number };
};

type ChatMessageRowProps = {
  msg: ChatMessageRowMessage;
  mine: boolean;
  meId: string;
  meRole: string;
  selected: boolean;
  selectionMode: boolean;
  canEdit: boolean;
  deletedForEveryone: boolean;
  showAvatar: boolean;
  showSenderLabel: boolean;
  highlightMessageId: string | null;
  isInbox: boolean;
  isGroupChat: boolean;
  reactionPickerOpen: boolean;
  avatarUrl: (path: string) => string;
  renderText: (text: string) => ReactNode;
  getTickState: (msg: ChatMessageRowMessage) => "sent" | "delivered" | "seen";
  onToggleReaction: (messageId: string, emoji: string) => void;
  onReactionPickerOpenChange: (open: boolean) => void;
  onReply: () => void;
  onJumpToQuotedMessage: (messageId: string) => void;
  onForward: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onPin: () => void;
  onStar: () => void;
  onInfo: () => void;
  onSeenBy: () => void;
  onCreateTask: () => void;
  onSelect: () => void;
  onOpenThread: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
  onPollUpdated: () => void;
  initials: (name: string) => string;
};

function MessageToolbar({
  onReact,
  onReply,
  moreMenu,
  minimal,
  forceVisible,
}: {
  onReact?: () => void;
  onReply?: () => void;
  moreMenu: ReactNode;
  /** Deleted / system messages — only show the ⋮ menu in the hover pill. */
  minimal?: boolean;
  forceVisible?: boolean;
}) {
  return (
    <div
      className={cn(
        "pointer-events-auto inline-flex w-fit shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-hop-ink/10 bg-hop-white p-0.5 shadow-sm",
        "transition-all duration-200 ease-out",
        forceVisible
          ? "lg:scale-100 lg:opacity-100"
          : "lg:scale-95 lg:opacity-0 lg:group-hover/msg:scale-100 lg:group-hover/msg:opacity-100",
      )}
    >
      {!minimal ? (
        <>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 rounded-full p-0 text-hop-slate hover:bg-hop-paper hover:text-hop-ink max-lg:hidden"
            onClick={onReact}
            aria-label="React"
          >
            <Smile className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 rounded-full p-0 text-hop-slate hover:bg-hop-paper hover:text-hop-ink max-lg:hidden"
            onClick={onReply}
            aria-label="Reply"
          >
            <Reply className="h-3.5 w-3.5" />
          </Button>
        </>
      ) : null}
      {moreMenu}
    </div>
  );
}

export function ChatMessageRow({
  msg,
  mine,
  meId,
  meRole,
  selected,
  selectionMode,
  canEdit,
  deletedForEveryone,
  showAvatar,
  showSenderLabel,
  highlightMessageId,
  isInbox,
  isGroupChat,
  reactionPickerOpen,
  avatarUrl,
  renderText,
  getTickState,
  onToggleReaction,
  onReactionPickerOpenChange,
  onReply,
  onJumpToQuotedMessage,
  onForward,
  onCopy,
  onDelete,
  onEdit,
  onPin,
  onStar,
  onInfo,
  onSeenBy,
  onCreateTask,
  onSelect,
  onOpenThread,
  onOpenTask,
  onOpenProject,
  onPollUpdated,
  initials,
}: ChatMessageRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressArmed = useRef(false);
  const meta = msg.metadata ?? {};
  const tickState = getTickState(msg);
  const isVoiceMessage =
    msg.messageType === "VOICE" ||
    (msg.attachments.length > 0 && msg.attachments[0].mimeType.startsWith("audio/"));
  const canShowTaskAction =
    !isInbox &&
    msg.messageType !== "SYSTEM" &&
    msg.messageType !== "TASK_CARD" &&
    msg.messageType !== "PROJECT_CARD" &&
    msg.messageType !== "POLL" &&
    msg.messageType !== "REMINDER_CARD" &&
    msg.messageType !== "STICKER" &&
    typeof meta.convertedToTaskId !== "string";

  function cancelLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pressOrigin.current = null;
    longPressArmed.current = false;
  }

  function isInteractiveTarget(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest("button, a, input, textarea, select, [role='slider'], [role='menuitem']"));
  }

  function openMessageActions() {
    if (selectionMode) return;
    setMenuOpen(true);
  }

  function onBubblePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (selectionMode || event.pointerType === "mouse") return;
    if (isInteractiveTarget(event.target)) return;
    cancelLongPress();
    pressOrigin.current = { x: event.clientX, y: event.clientY };
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      longPressArmed.current = true;
    }, 420);
  }

  function onBubblePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pressOrigin.current) return;
    const dx = event.clientX - pressOrigin.current.x;
    const dy = event.clientY - pressOrigin.current.y;
    if (dx * dx + dy * dy > 64) cancelLongPress();
  }

  function onBubblePointerUp() {
    if (longPressArmed.current) {
      longPressArmed.current = false;
      pressOrigin.current = null;
      openMessageActions();
      return;
    }
    cancelLongPress();
  }

  useEffect(() => () => cancelLongPress(), []);

  const moreMenu = (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 rounded-full p-0 text-hop-slate hover:bg-hop-paper hover:text-hop-ink"
            aria-label="More actions"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </Button>
        }
      />
      <DropdownMenuContent align={mine ? "end" : "start"} className="w-48 border-chat-border bg-chat-elevated text-chat-fg">
        {deletedForEveryone ? (
          <>
            <DropdownMenuItem onClick={onSelect}>
              <CheckSquare className="h-4 w-4" />
              Select
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </>
        ) : (
          <>
        <DropdownMenuItem onClick={onReply}>
          <Reply className="h-4 w-4" />
          Reply
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onReactionPickerOpenChange(true)}>
          <Smile className="h-4 w-4" />
          React
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onForward}>
          <Send className="h-4 w-4" />
          Forward
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCopy}>
          <Copy className="h-4 w-4" />
          Copy
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onSelect}>
          <CheckSquare className="h-4 w-4" />
          Select
        </DropdownMenuItem>
        {canShowTaskAction ? (
          <DropdownMenuItem onClick={onCreateTask}>
            <ListTodo className="h-4 w-4" />
            Create task
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onStar}>
          <Star className={cn("h-4 w-4", msg.isStarred && "fill-amber-300 text-amber-300")} />
          {msg.isStarred ? "Unstar" : "Star"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onInfo}>
          <Info className="h-4 w-4" />
          Message info
        </DropdownMenuItem>
        {mine && isGroupChat ? (
          <DropdownMenuItem onClick={onSeenBy}>
            <CheckCheck className="h-4 w-4" />
            Seen by
          </DropdownMenuItem>
        ) : null}
        {(mine || meRole === "ADMIN") && (
          <>
            <DropdownMenuSeparator />
            {mine ? (
              <>
                <DropdownMenuItem disabled={!canEdit} onClick={onEdit}>
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onPin}>
                  <Pin className="h-4 w-4" />
                  {msg.isPinned ? "Unpin" : "Pin"}
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              {mine ? "Delete" : "Delete (moderate)"}
            </DropdownMenuItem>
          </>
        )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      {!mine && showAvatar ? (
        <Avatar size="sm" className="mr-2 mt-auto h-8 w-8 shrink-0 self-end">
          {msg.sender.avatarPath ? (
            <AvatarImage src={avatarUrl(msg.sender.avatarPath)} alt={msg.sender.fullName} />
          ) : null}
          <AvatarFallback className="bg-hop-paper text-xs text-hop-slate">
            {initials(msg.sender.fullName || "?")}
          </AvatarFallback>
        </Avatar>
      ) : !mine ? (
        <div className="mr-2 w-8 shrink-0" aria-hidden />
      ) : null}

      {selectionMode || selected ? (
        <button
          type="button"
          className={cn(
            "mr-2 flex h-5 w-5 shrink-0 items-center justify-center self-center rounded-full border transition",
            selected
              ? "border-hop-forest bg-hop-forest text-white"
              : "border-hop-ink/25 bg-hop-white text-transparent hover:border-hop-forest/50",
          )}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          aria-label={selected ? "Deselect message" : "Select message"}
          aria-pressed={selected}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </button>
      ) : null}

      <div
        className={cn(
          "group/msg relative flex min-w-0 max-w-[min(88%,34rem)] flex-col sm:max-w-xl",
          mine && "items-end",
          !selectionMode && mine && "lg:pl-10",
          !selectionMode && !mine && "lg:pr-10",
        )}
      >
        {showSenderLabel ? (
          <p className="mb-1 px-1 text-[12px] font-medium text-hop-forest">{msg.sender.fullName}</p>
        ) : null}

        <div className={cn("relative w-full", mine ? "flex flex-col items-end" : "flex flex-col items-start")}>
          <div className="relative w-fit max-w-full">
            <motion.div
              onPointerDown={onBubblePointerDown}
              onPointerMove={onBubblePointerMove}
              onPointerUp={onBubblePointerUp}
              onPointerCancel={cancelLongPress}
              onContextMenu={(event) => {
                if (selectionMode || isInteractiveTarget(event.target)) return;
                event.preventDefault();
                cancelLongPress();
                openMessageActions();
              }}
              className={cn(
                "relative min-w-[5.5rem] max-w-full rounded-2xl transition-shadow duration-200 max-lg:select-none max-lg:[-webkit-touch-callout:none]",
                deletedForEveryone
                  ? cn("px-2.5 py-1.5", deletedMessageBubbleClass(mine))
                  : cn(
                      "shadow-sm",
                      isVoiceMessage ? "min-w-[13rem] px-2.5 py-2" : "px-3 py-2",
                      !isVoiceMessage && msg.attachments.length > 0 ? "min-w-[12rem]" : "",
                      ["TASK_CARD", "PROJECT_CARD", "POLL", "REMINDER_CARD"].includes(msg.messageType) ? "w-[18.5rem] max-w-full" : "",
                      mine
                        ? "rounded-br-md border border-hop-forest/25 bg-chat-bubble-out text-chat-bubble-out-fg"
                        : "rounded-bl-md border border-hop-ink/10 bg-chat-bubble-in text-chat-bubble-in-fg shadow-sm",
                    ),
                selected && "ring-2 ring-hop-forest/30",
                msg.isPinned && !deletedForEveryone && "ring-1 ring-hop-forest/35",
                highlightMessageId === msg.id && "ring-2 ring-hop-forest ring-offset-2 ring-offset-chat-shell",
              )}
            >
            {msg.isStarred ? (
              <Star
                className="absolute left-2 top-2 h-3.5 w-3.5 fill-amber-300 text-amber-300"
                aria-label="Starred"
              />
            ) : null}

              <div className={cn(msg.isStarred && "pl-5", isVoiceMessage && !deletedForEveryone && "pb-5", deletedForEveryone && "flex min-h-[2rem] flex-1 flex-col")}>
              {typeof meta.convertedToTaskId === "string" && meta.convertedToTaskId ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(meta.convertedToTaskId as string)}
                  className={cn(
                    "mb-2 flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition",
                    mine
                      ? "border-white/25 bg-white/15 text-white hover:bg-white/25"
                      : "border-hop-forest/30 bg-hop-paper text-hop-forest hover:bg-hop-mint/20",
                  )}
                >
                  <ListTodo className="h-3.5 w-3.5" />
                  Open linked task
                </button>
              ) : null}

              {msg.replyTo && !deletedForEveryone ? (
                <button
                  type="button"
                  className={cn(
                    "mb-2 w-full rounded-xl border px-3 py-2 text-left transition",
                    mine
                      ? "border-white/20 bg-white/10 hover:bg-white/15"
                      : "border-hop-ink/10 bg-hop-paper hover:bg-hop-mint/15",
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToQuotedMessage(msg.replyTo!.id);
                  }}
                  title="Jump to quoted message"
                >
                  <div className="text-xs opacity-80">{msg.replyTo.senderFullName}</div>
                  <div className="line-clamp-2 whitespace-pre-wrap text-xs">{renderText(msg.replyTo.body)}</div>
                </button>
              ) : null}

              {deletedForEveryone ? (
                <ChatDeletedMessage mine={mine} />
              ) : (
                <ChatMessageBody
                  messageType={msg.messageType}
                  metadata={meta}
                  body={msg.body}
                  attachments={msg.attachments}
                  mine={mine}
                  meId={meId}
                  messageId={msg.id}
                  renderText={renderText}
                  onOpenTask={onOpenTask}
                  onOpenProject={onOpenProject}
                  onPollUpdated={onPollUpdated}
                />
              )}

              {(msg.threadReplyCount ?? 0) > 0 ? (
                <button
                  type="button"
                  onClick={onOpenThread}
                  className={cn(
                    "mt-2 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition",
                    mine
                      ? "bg-white/15 text-white hover:bg-white/25"
                      : "bg-hop-paper text-hop-forest hover:bg-hop-mint/20",
                  )}
                >
                  <MessagesSquare className="h-3 w-3" />
                  {msg.threadReplyCount} repl{msg.threadReplyCount === 1 ? "y" : "ies"}
                </button>
              ) : null}

              <div
                className={cn(
                  "flex items-end gap-1",
                  isVoiceMessage && !deletedForEveryone
                    ? "absolute bottom-1.5 right-2"
                    : deletedForEveryone
                      ? "mt-auto justify-end pt-1"
                      : "mt-1 justify-end",
                )}
              >
                {!isVoiceMessage && !deletedForEveryone && typeof meta.forwardedFromMessageId === "string" ? (
                  <span className={cn("mr-auto text-xs font-medium", mine ? "text-white/75" : "text-hop-slate")}>Forwarded</span>
                ) : !isVoiceMessage && !deletedForEveryone ? (
                  <span className="mr-auto" />
                ) : null}
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 whitespace-nowrap text-xs leading-none",
                    mine ? "text-white/80" : "text-hop-slate",
                    isVoiceMessage && !deletedForEveryone ? "rounded px-1 py-0.5" : "",
                    isVoiceMessage && !deletedForEveryone && (mine ? "bg-white/10" : "bg-hop-paper"),
                    deletedForEveryone && "opacity-70",
                  )}
                >
                  {msg.editedAt ? <span>edited</span> : null}
                  <span>{formatTime(msg.createdAt)}</span>
                  {mine ? (
                    tickState === "sent" ? (
                      <Check className="h-3 w-3 text-white/80" />
                    ) : tickState === "delivered" ? (
                      <CheckCheck className="h-3 w-3 text-white/80" />
                    ) : (
                      <button
                        type="button"
                        className={cn("inline-flex", isGroupChat && "cursor-pointer rounded-sm hover:opacity-80")}
                        onClick={(e) => {
                          if (!isGroupChat) return;
                          e.stopPropagation();
                          onSeenBy();
                        }}
                        title={isGroupChat ? "Seen by" : undefined}
                      >
                        <CheckCheck className="h-3 w-3 text-hop-mint" />
                      </button>
                    )
                  ) : null}
                </span>
              </div>
            </div>
          </motion.div>

            {!selectionMode ? (
              <div
                className={cn(
                  "absolute z-30",
                  "max-lg:pointer-events-none max-lg:h-px max-lg:w-px max-lg:overflow-hidden max-lg:opacity-0",
                  "lg:top-1/2 lg:-translate-y-1/2 lg:pointer-events-none lg:group-hover/msg:pointer-events-auto lg:hover:pointer-events-auto",
                  mine ? "max-lg:right-2 max-lg:top-2 lg:right-full lg:mr-1.5" : "max-lg:left-2 max-lg:top-2 lg:left-full lg:ml-1.5",
                  menuOpen && "lg:pointer-events-auto lg:opacity-100",
                )}
              >
                <MessageToolbar
                  minimal={deletedForEveryone}
                  forceVisible={menuOpen}
                  onReact={deletedForEveryone ? undefined : () => onReactionPickerOpenChange(true)}
                  onReply={deletedForEveryone ? undefined : onReply}
                  moreMenu={moreMenu}
                />
              </div>
            ) : null}

          {!deletedForEveryone && (msg.reactions.length > 0 || reactionPickerOpen) ? (
            <ChatMessageReactions
              messageId={msg.id}
              reactions={msg.reactions}
              meId={meId}
              align={mine ? "end" : "start"}
              hideAddButton
              pickerOpen={reactionPickerOpen}
              onPickerOpenChange={onReactionPickerOpenChange}
              onToggle={onToggleReaction}
              className="relative z-10 mt-1.5 px-0.5"
            />
          ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
