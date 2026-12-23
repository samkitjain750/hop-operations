import { initials } from "@/lib/ui-helpers";
import { Archive, ArchiveRestore, Bell, BellOff, Hash, Inbox, MoreVertical, Pin, PinOff } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { conversationLabel, formatConversationTime, type ConversationListItem } from "@/lib/chat/conversation-list";
import { apiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

export type ChatConversationRowProps = {
  conv: ConversationListItem & { iconUrl?: string | null; online?: boolean };
  active: boolean;
  icon?: React.ReactNode;
  onSelect: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onArchive: (id: string, archived: boolean) => void;
  onMute: (id: string, muteHours: number | null) => void;
};

export function ChatConversationRow({
  conv,
  active,
  icon,
  onSelect,
  onPin,
  onArchive,
  onMute,
}: ChatConversationRowProps) {
  const label = conversationLabel(conv);
  const groupIcon = conv.iconUrl ? apiUrl(conv.iconUrl) : null;
  const renderedIcon =
    conv.type === "DM" ? (
      <Avatar size="sm" className="h-9 w-9">
        {conv.peer?.user.avatarPath ? (
          <AvatarImage src={apiUrl(`/api/profile/avatar/${conv.peer.user.avatarPath}`)} alt={label} className="object-cover" />
        ) : null}
        <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(label)}</AvatarFallback>
      </Avatar>
    ) : conv.type === "INBOX" ? (
      icon ?? <Inbox className="h-4 w-4 text-hop-forest" />
    ) : groupIcon ? (
      <Avatar size="sm" className="h-9 w-9">
        <AvatarImage src={groupIcon} alt={label} className="object-cover" />
        <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(label)}</AvatarFallback>
      </Avatar>
    ) : (
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-hop-forest text-white [&_svg]:text-white">
        {icon ?? <Hash className="h-4 w-4" />}
      </span>
    );

  return (
    <div
      className={cn(
        "group relative mx-1 mb-0.5 flex w-[calc(100%-0.5rem)] items-center gap-0.5 rounded-xl transition-colors",
        active ? "bg-hop-forest/10" : "hover:bg-hop-paper",
      )}
    >
      <button type="button" onClick={() => onSelect(conv.id)} className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2.5 text-left">
        <span className="relative inline-flex shrink-0 text-white">
          {renderedIcon}
          {conv.type === "DM" && conv.online ? (
            <span
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-hop-white bg-hop-forest"
              aria-label="Online"
            />
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            {conv.isPinned ? <Pin className="h-3 w-3 shrink-0 text-hop-slate" /> : null}
            {conv.isMuted ? <BellOff className="h-3 w-3 shrink-0 text-hop-slate" /> : null}
            <p className={cn("truncate text-[15px] leading-snug text-hop-ink", conv.unreadCount > 0 ? "font-semibold" : "font-medium")}>
              {label}
            </p>
          </div>
          <p className="truncate text-sm text-hop-slate">{(conv.lastMessagePreview ?? "").replace(/\*\*|__|`/g, "")}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 self-start pt-0.5">
          {conv.lastMessageAt ? (
            <span className="text-xs leading-none tabular-nums text-hop-slate">{formatConversationTime(conv.lastMessageAt)}</span>
          ) : null}
          {conv.unreadCount > 0 ? (
            <Badge className={cn("min-w-[1.25rem] justify-center rounded-full px-1.5 text-xs font-medium leading-none", conv.isMuted ? "bg-hop-paper text-hop-slate" : "bg-hop-forest text-white")}>
              {conv.unreadCount}
            </Badge>
          ) : null}
        </div>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="mr-1 h-8 w-8 shrink-0 text-hop-slate"
              aria-label="Chat options"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-44 border-hop-ink/10 bg-hop-white">
          <DropdownMenuItem onClick={() => onPin(conv.id, !conv.isPinned)}>
            {conv.isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
            {conv.isPinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
          {conv.isMuted ? (
            <DropdownMenuItem onClick={() => onMute(conv.id, null)}>
              <Bell className="h-4 w-4" />
              Unmute
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onClick={() => onMute(conv.id, 1)}>
                <BellOff className="h-4 w-4" />
                Mute 1 hour
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onMute(conv.id, 8)}>Mute 8 hours</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onMute(conv.id, 0)}>Mute forever</DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onArchive(conv.id, !conv.isArchived)}>
            {conv.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
            {conv.isArchived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
