import { initials } from "@/lib/ui-helpers";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  BellOff,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Hash,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  Pin,
  Search,
  Shield,
  Star,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import { ChatMessageAttachment } from "@/components/chat/chat-message-attachment";
import { ChatMediaGallery, type GalleryMediaItem } from "@/components/chat/chat-media-gallery";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { attachmentKind, formatFileSize } from "@/lib/chat/media";
import { GROUP_NAME_MAX_LENGTH, type ChatMemberRole } from "@/lib/chat/groups";
import { formatDate, formatTime } from "@/lib/datetime";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type ChatUser = {
  id: string;
  fullName: string;
  email: string;
  online?: boolean;
  avatarPath?: string | null;
};

type Conversation = {
  id: string;
  type: "CHANNEL" | "DM" | "INBOX";
  name: string;
  slug: string | null;
  description?: string | null;
  iconUrl?: string | null;
  isPinned?: boolean;
  isMuted?: boolean;
  online?: boolean;
  peer?: { userId: string; user: ChatUser } | null;
  members?: Array<{ userId: string; memberRole?: ChatMemberRole; user: ChatUser }>;
};

type SidebarMessage = {
  id: string;
  body: string;
  messageType: string;
  createdAt: string;
  senderId: string;
  isPinned: boolean;
  isStarred?: boolean;
  sender: { fullName: string; avatarPath?: string | null };
  attachments: Array<{ id: string; fileName: string; storagePath: string; mimeType: string; sizeBytes?: number }>;
};

export type ChatInfoSidebarProps = {
  active: Conversation;
  meId: string;
  meRole: string;
  myMemberRole: ChatMemberRole | null;
  contacts: ChatUser[];
  messages: SidebarMessage[];
  galleryMedia: GalleryMediaItem[];
  canManageMembers: boolean;
  canLeaveGroup: boolean;
  detailAvailableMembers: ChatUser[];
  detailsAddUserId: string;
  detailsMemberBusy: boolean;
  panelHeaderClass: string;
  onSetAddUserId: (id: string) => void;
  onAddMember: () => void;
  onRemoveMember: (userId: string) => void;
  onLeaveGroup: () => void;
  onPromoteMember: (userId: string, role: ChatMemberRole) => void;
  onJumpToMessage: (messageId: string) => void;
  onOpenDm: (userId: string) => void;
  onToggleMute: () => void;
  onTogglePin: () => void;
  onOpenSearch: () => void;
  onOpenGroupSettings: () => void;
  onArchiveChat: () => void;
  onClose: () => void;
  canEditGroupProfile?: boolean;
  onGroupUpdated?: (conversation: Conversation) => void;
  embedded?: boolean;
};

function messagePreview(msg: SidebarMessage) {
  if (msg.body.trim()) return msg.body.trim();
  if (msg.messageType === "VOICE") return "Voice message";
  if (msg.attachments.length) return msg.attachments[0]?.fileName ?? "Attachment";
  return "Message";
}

function memberRoleLabel(role: ChatMemberRole) {
  if (role === "OWNER") return "Owner";
  if (role === "ADMIN") return "Admin";
  return "Member";
}

function SectionCard({
  title,
  icon: Icon,
  children,
  defaultOpen = true,
  action,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  defaultOpen?: boolean;
  action?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition hover:bg-hop-paper"
        onClick={() => setOpen((v) => !v)}
      >
        {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 text-hop-forest" /> : null}
        <span className="flex-1 text-sm font-medium text-hop-ink">{title}</span>
        {action}
        {open ? <ChevronDown className="h-3.5 w-3.5 text-hop-slate" /> : <ChevronRight className="h-3.5 w-3.5 text-hop-slate" />}
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="border-t border-hop-ink/10 px-3 pb-3 pt-2">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function QuickAction({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex flex-col items-center gap-1.5 rounded-xl border border-hop-ink/10 bg-hop-white px-2 py-2.5 transition-colors",
        "hover:border-hop-forest/30 hover:bg-hop-forest/[0.04]",
        active && "border-hop-forest/30 bg-hop-forest/10",
      )}
    >
      <span
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-lg bg-hop-paper text-hop-forest transition",
          active && "bg-hop-forest/10",
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-xs font-medium text-hop-slate group-hover:text-hop-ink">{label}</span>
    </button>
  );
}

function MemberRow({
  member,
  online,
  meId,
  canManage,
  myRole,
  busy,
  onMessage,
  onRemove,
  onPromote,
}: {
  member: { userId: string; memberRole?: ChatMemberRole; user: ChatUser };
  online: boolean;
  meId: string;
  canManage: boolean;
  myRole: ChatMemberRole | null;
  busy: boolean;
  onMessage: () => void;
  onRemove: () => void;
  onPromote: (role: ChatMemberRole) => void;
}) {
  const role = member.memberRole ?? "MEMBER";
  const isSelf = member.userId === meId;
  const canPromote = canManage && !isSelf && myRole === "OWNER" && role !== "OWNER";
  const canRemove = canManage && !isSelf;

  return (
    <div className="group flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-hop-paper">
      <span className="relative shrink-0">
        <Avatar size="sm">
          {member.user.avatarPath ? (
            <AvatarImage src={apiUrl(`/api/profile/avatar/${member.user.avatarPath}`)} alt={member.user.fullName} />
          ) : null}
          <AvatarFallback className="bg-hop-paper text-xs text-hop-ink">{initials(member.user.fullName)}</AvatarFallback>
        </Avatar>
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-hop-white",
            online ? "bg-hop-forest" : "bg-hop-slate/40",
          )}
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-hop-ink">
          {member.user.fullName}
          {isSelf ? <span className="ml-1 text-xs font-normal text-hop-slate">(you)</span> : null}
        </p>
        <p className="text-xs text-hop-slate">{memberRoleLabel(role)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        {!isSelf ? (
          <Button type="button" variant="ghost" size="icon-sm" className="h-7 w-7 text-hop-slate hover:text-hop-ink" onClick={onMessage} aria-label="Message">
            <MessageCircle className="h-3.5 w-3.5" />
          </Button>
        ) : null}
        {(canRemove || canPromote) ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-hop-slate transition hover:bg-hop-paper hover:text-hop-ink disabled:opacity-50"
              disabled={busy}
              aria-label="Member actions"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[140px]">
              {canPromote ? (
                <>
                  <DropdownMenuItem onClick={() => onPromote("ADMIN")}>Promote to admin</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onPromote("OWNER")}>Make owner</DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              {canRemove ? (
                <DropdownMenuItem className="text-red-600 focus:text-red-600" onClick={onRemove}>
                  <UserMinus className="mr-2 h-3.5 w-3.5" />
                  Remove
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  );
}

function MessageCard({
  msg,
  onJump,
}: {
  msg: SidebarMessage;
  onJump: () => void;
}) {
  return (
    <div className="group rounded-lg border border-hop-ink/10 bg-hop-paper p-2.5 transition hover:border-hop-forest/20 hover:bg-hop-forest/[0.04]">
      <p className="line-clamp-2 text-sm leading-relaxed text-hop-ink">{messagePreview(msg)}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-hop-forest">{msg.sender.fullName}</p>
          <p className="text-xs text-hop-slate">{formatDate(msg.createdAt)} · {formatTime(msg.createdAt)}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7 shrink-0 text-hop-slate opacity-100 transition hover:text-hop-forest sm:opacity-0 sm:group-hover:opacity-100"
          onClick={onJump}
          aria-label="Jump to message"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function MediaThumb({ item }: { item: GalleryMediaItem }) {
  return (
    <div className="aspect-square overflow-hidden rounded-lg border border-hop-ink/10 bg-hop-paper">
      <ChatMessageAttachment
        attachment={item}
        messageType={item.messageType}
        className="h-full w-full [&_button]:h-full [&_button]:w-full [&_img]:h-full [&_img]:max-h-none [&_img]:w-full [&_img]:rounded-none [&_img]:object-cover [&_video]:h-full [&_video]:max-h-none [&_video]:w-full [&_video]:rounded-none"
      />
    </div>
  );
}

export function ChatInfoSidebar({
  active,
  meId,
  myMemberRole,
  contacts,
  messages,
  galleryMedia,
  canManageMembers,
  canLeaveGroup,
  detailAvailableMembers,
  detailsAddUserId,
  detailsMemberBusy,
  panelHeaderClass,
  onSetAddUserId,
  onAddMember,
  onRemoveMember,
  onLeaveGroup,
  onPromoteMember,
  onJumpToMessage,
  onOpenDm,
  onToggleMute,
  onTogglePin,
  onOpenSearch,
  onOpenGroupSettings,
  onArchiveChat,
  onClose,
  canEditGroupProfile = false,
  onGroupUpdated,
  embedded = false,
}: ChatInfoSidebarProps) {
  const [mediaExpanded, setMediaExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [iconPreviewOpen, setIconPreviewOpen] = useState(false);
  const [iconViewOpen, setIconViewOpen] = useState(false);
  const [pendingIconFile, setPendingIconFile] = useState<File | null>(null);
  const [pendingIconPreview, setPendingIconPreview] = useState<string | null>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const isDm = active.type === "DM";
  const isGroup = active.type === "CHANNEL";
  const displayName = isDm ? active.peer?.user.fullName ?? active.name : active.name;
  const members = active.members ?? [];
  const memberCount = members.length || (isDm ? 2 : 0);

  const onlineMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const c of contacts) map.set(c.id, Boolean(c.online));
    if (isDm && active.peer) map.set(active.peer.userId, Boolean(active.online));
    return map;
  }, [contacts, isDm, active.peer, active.online]);

  const onlineCount = useMemo(() => {
    if (isDm) return active.online ? 1 : 0;
    return members.filter((m) => onlineMap.get(m.userId)).length;
  }, [isDm, active.online, members, onlineMap]);

  const pinned = useMemo(() => messages.filter((m) => m.isPinned), [messages]);
  const starred = useMemo(() => messages.filter((m) => m.isStarred), [messages]);

  const visualMedia = useMemo(
    () => galleryMedia.filter((i) => {
      const k = attachmentKind(i.mimeType, i.messageType);
      return k === "image" || k === "gif" || k === "video";
    }),
    [galleryMedia],
  );

  const sharedFiles = useMemo(
    () => galleryMedia.filter((i) => {
      const k = attachmentKind(i.mimeType, i.messageType);
      return k === "file" || k === "pdf";
    }),
    [galleryMedia],
  );

  const previewMedia = visualMedia.slice(0, 4);

  const avatarSrc = isDm
    ? active.peer?.user.avatarPath
      ? apiUrl(`/api/profile/avatar/${active.peer.user.avatarPath}`)
      : null
    : active.iconUrl
      ? apiUrl(active.iconUrl)
      : null;

  const subtitle = isDm
    ? active.online
      ? "Online"
      : "Offline"
    : `${memberCount} member${memberCount === 1 ? "" : "s"} · ${onlineCount} online`;

  async function saveGroupName() {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      toast.error("Group name cannot be empty");
      return;
    }
    if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
      toast.error(`Group name cannot exceed ${GROUP_NAME_MAX_LENGTH} characters`);
      return;
    }
    if (trimmed === active.name) {
      setEditingName(false);
      return;
    }
    setProfileSaving(true);
    const { body } = await apiJson<Conversation>(`/api/chat/conversations/${active.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: trimmed }),
    });
    setProfileSaving(false);
    if (body.success && body.data) {
      toast.success("Group name updated");
      onGroupUpdated?.(body.data);
      setEditingName(false);
    } else {
      toast.error(body.message ?? "Could not update group name");
    }
  }

  async function uploadGroupIcon(file: File) {
    setProfileSaving(true);
    const fd = new FormData();
    fd.append("icon", file);
    const res = await apiFetch(`/api/chat/conversations/${active.id}/icon`, {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    const json = await res.json();
    setProfileSaving(false);
    if (json?.success && json.data) {
      toast.success("Group photo updated");
      onGroupUpdated?.(json.data);
      closeIconPreview();
    } else {
      toast.error(json?.message ?? "Could not update group photo");
    }
  }

  async function removeGroupIcon() {
    setProfileSaving(true);
    const { body } = await apiJson<Conversation>(`/api/chat/conversations/${active.id}/icon`, {
      method: "DELETE",
      credentials: "include",
    });
    setProfileSaving(false);
    if (body.success && body.data) {
      toast.success("Group photo removed");
      onGroupUpdated?.(body.data);
    } else {
      toast.error(body.message ?? "Could not remove group photo");
    }
  }

  function closeIconPreview() {
    setIconPreviewOpen(false);
    setPendingIconFile(null);
    setPendingIconPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  function handleIconFileSelected(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      return;
    }
    if (pendingIconPreview) URL.revokeObjectURL(pendingIconPreview);
    setPendingIconFile(file);
    setPendingIconPreview(URL.createObjectURL(file));
    setIconPreviewOpen(true);
  }

  useEffect(() => {
    return () => {
      if (pendingIconPreview) URL.revokeObjectURL(pendingIconPreview);
    };
  }, [pendingIconPreview]);

  function startEditingName() {
    setNameDraft(active.name);
    setEditingName(true);
  }

  function handleAvatarClick() {
    if (avatarSrc) {
      setIconViewOpen(true);
      return;
    }
    if (canEditGroupProfile) iconInputRef.current?.click();
  }

  const avatarButton = (
    <>
      {isGroup && !avatarSrc ? (
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-hop-forest/20 bg-hop-forest/10 text-hop-forest">
          <Hash className="h-7 w-7" />
        </div>
      ) : (
        <Avatar key={`${active.id}:${avatarSrc ?? "fallback"}`} className="h-16 w-16 rounded-2xl border border-hop-ink/10">
          {avatarSrc ? <AvatarImage src={avatarSrc} alt={displayName} className="rounded-2xl object-cover" /> : null}
          <AvatarFallback className="rounded-2xl bg-hop-forest text-lg text-white">{initials(displayName)}</AvatarFallback>
        </Avatar>
      )}
      {avatarSrc ? (
        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-chat-date-bg opacity-0 transition-opacity group-hover/avatar:opacity-100">
          <ZoomIn className="h-5 w-5 text-white" />
        </span>
      ) : canEditGroupProfile ? (
        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-chat-date-bg opacity-0 transition-opacity group-hover/avatar:opacity-100">
          {profileSaving ? <Loader2 className="h-5 w-5 animate-spin text-white" /> : <Camera className="h-5 w-5 text-white" />}
        </span>
      ) : null}
    </>
  );

  return (
    <>
      <div
        className={cn(
          "flex h-full flex-col",
          embedded
            ? "min-h-0 flex-1 bg-hop-paper"
            : "w-80 shrink-0 border-l border-hop-ink/10 bg-hop-paper",
        )}
      >
        {!embedded ? (
          <div className={cn(panelHeaderClass, "justify-between px-3")}>
            <span className="text-sm font-medium text-hop-ink">Contact info</span>
            <Button type="button" variant="ghost" size="icon-sm" className="h-7 w-7 text-hop-slate hover:text-hop-ink" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : null}

        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", embedded && "hop-scrollbar-premium")}>
          <div className={cn("space-y-3 p-3", embedded && "mx-auto w-full max-w-xl pb-8 pt-4")}>
            {/* SECTION 1 — Chat header */}
            <div className="relative overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white p-5">
              <div className="flex flex-col items-center text-center">
                <div className="relative mb-3">
                  {canEditGroupProfile ? (
                    <>
                      <input
                        ref={iconInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleIconFileSelected(file);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={profileSaving}
                        onClick={handleAvatarClick}
                        className="group/avatar relative block disabled:opacity-60"
                        aria-label={avatarSrc ? "View profile picture" : "Set profile picture"}
                      >
                        {avatarButton}
                      </button>
                    </>
                  ) : avatarSrc ? (
                    <button
                      type="button"
                      onClick={() => setIconViewOpen(true)}
                      className="group/avatar relative block"
                      aria-label="View profile picture"
                    >
                      {avatarButton}
                    </button>
                  ) : isGroup && !avatarSrc ? (
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-hop-forest/20 bg-hop-forest/10 text-hop-forest">
                      <Hash className="h-7 w-7" />
                    </div>
                  ) : (
                    <Avatar key={`${active.id}:${avatarSrc ?? "fallback"}:preview`} className="h-16 w-16 rounded-2xl border border-hop-ink/10">
                      {avatarSrc ? <AvatarImage src={avatarSrc} alt={displayName} className="rounded-2xl object-cover" /> : null}
                      <AvatarFallback className="rounded-2xl bg-hop-forest text-lg text-white">{initials(displayName)}</AvatarFallback>
                    </Avatar>
                  )}
                  {isDm && active.online ? (
                    <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2 border-hop-white bg-hop-forest" />
                  ) : null}
                </div>
                {canEditGroupProfile ? (
                  <div className="mb-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      disabled={profileSaving}
                      onClick={() => iconInputRef.current?.click()}
                      className="text-sm font-medium text-hop-forest transition hover:text-hop-forest/80 disabled:opacity-50"
                    >
                      {avatarSrc ? "Change photo" : "Set profile picture"}
                    </button>
                    {avatarSrc ? (
                      <button
                        type="button"
                        disabled={profileSaving}
                        onClick={() => void removeGroupIcon()}
                        className="text-sm font-medium text-hop-slate transition hover:text-red-600 disabled:opacity-50"
                      >
                        Remove photo
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {canEditGroupProfile && editingName ? (
                  <div className="flex w-full max-w-[220px] items-center gap-1.5">
                    <Input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      disabled={profileSaving}
                      autoFocus
                      maxLength={GROUP_NAME_MAX_LENGTH}
                      className="h-8 border-hop-ink/12 bg-hop-white text-center text-sm text-hop-ink"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveGroupName();
                        if (e.key === "Escape") setEditingName(false);
                      }}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      disabled={profileSaving}
                      className="h-8 w-8 shrink-0 bg-hop-forest hover:bg-hop-forest"
                      onClick={() => void saveGroupName()}
                      aria-label="Save group name"
                    >
                      {profileSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                ) : (
                  <div className="flex max-w-full items-center justify-center gap-1.5">
                    <h2 className="truncate font-display text-lg font-bold tracking-tight text-hop-ink">{displayName}</h2>
                    {canEditGroupProfile ? (
                      <button
                        type="button"
                        onClick={startEditingName}
                        className="shrink-0 rounded-md p-1 text-hop-slate transition hover:bg-hop-paper hover:text-hop-forest"
                        aria-label="Edit group name"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                )}
                <p className="mt-1 text-sm text-hop-slate">{subtitle}</p>
                {active.description ? (
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-hop-slate">{active.description}</p>
                ) : isGroup ? (
                  <p className="mt-2 text-sm text-hop-slate">No description</p>
                ) : null}
              </div>
            </div>

            {/* SECTION 2 — Quick actions */}
            <div className="grid grid-cols-5 gap-1.5">
              <QuickAction icon={Search} label="Search" onClick={onOpenSearch} />
              <QuickAction icon={active.isMuted ? BellOff : Bell} label={active.isMuted ? "Unmute" : "Mute"} active={active.isMuted} onClick={onToggleMute} />
              <QuickAction icon={Pin} label="Pin" active={active.isPinned} onClick={onTogglePin} />
              <QuickAction icon={Star} label="Starred" onClick={() => document.getElementById("chat-info-starred")?.scrollIntoView({ behavior: "smooth" })} />
              <QuickAction icon={ImageIcon} label="Media" onClick={() => document.getElementById("chat-info-media")?.scrollIntoView({ behavior: "smooth" })} />
            </div>

            {/* SECTION 3 — Members */}
            {isGroup && members.length > 0 ? (
              <SectionCard
                title={`Members · ${memberCount}`}
                icon={Users}
                action={
                  canManageMembers ? (
                    <button
                      type="button"
                      className="mr-1 rounded-md p-1 text-hop-slate hover:bg-hop-paper hover:text-hop-forest"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowAddMember((v) => !v);
                      }}
                      aria-label="Add member"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                    </button>
                  ) : null
                }
              >
                {showAddMember && canManageMembers ? (
                  <div className="mb-2 flex gap-1.5">
                    <select
                      value={detailsAddUserId}
                      onChange={(e) => onSetAddUserId(e.target.value)}
                      disabled={detailsMemberBusy}
                      className="min-w-0 flex-1 rounded-lg border border-hop-ink/12 bg-hop-white px-2 py-1.5 text-sm text-hop-ink outline-none focus:border-hop-forest/40"
                    >
                      <option value="">{detailAvailableMembers.length ? "Add member…" : "No one to add"}</option>
                      {detailAvailableMembers.map((c) => (
                        <option key={c.id} value={c.id}>{c.fullName}</option>
                      ))}
                    </select>
                    <Button type="button" size="sm" disabled={!detailsAddUserId || detailsMemberBusy} className="h-8 px-2.5 text-xs" onClick={onAddMember}>
                      Add
                    </Button>
                  </div>
                ) : null}
                <div className="space-y-0.5">
                  {members.map((m) => (
                    <MemberRow
                      key={m.userId}
                      member={m}
                      online={Boolean(onlineMap.get(m.userId))}
                      meId={meId}
                      canManage={canManageMembers}
                      myRole={myMemberRole}
                      busy={detailsMemberBusy}
                      onMessage={() => onOpenDm(m.userId)}
                      onRemove={() => onRemoveMember(m.userId)}
                      onPromote={(role) => onPromoteMember(m.userId, role)}
                    />
                  ))}
                </div>
              </SectionCard>
            ) : null}

            {/* SECTION 4 — Pinned */}
            <SectionCard title="Pinned messages" icon={Pin} defaultOpen={pinned.length > 0}>
              {pinned.length ? (
                <div className="space-y-2">
                  {pinned.map((m) => (
                    <MessageCard key={m.id} msg={m} onJump={() => onJumpToMessage(m.id)} />
                  ))}
                </div>
              ) : (
                <p className="py-2 text-center text-sm text-hop-slate">No pinned messages yet</p>
              )}
            </SectionCard>

            {/* SECTION 5 — Starred */}
            <div id="chat-info-starred">
              <SectionCard title="Starred messages" icon={Star} defaultOpen={starred.length > 0}>
                {starred.length ? (
                  <div className="space-y-2">
                    {starred.slice(0, 8).map((m) => (
                      <MessageCard key={m.id} msg={m} onJump={() => onJumpToMessage(m.id)} />
                    ))}
                  </div>
                ) : (
                  <p className="py-2 text-center text-sm text-hop-slate">No starred messages yet</p>
                )}
              </SectionCard>
            </div>

            {/* SECTION 6 — Shared media */}
            <div id="chat-info-media">
              <SectionCard
                title="Shared media"
                icon={ImageIcon}
                defaultOpen={visualMedia.length > 0}
                action={
                  galleryMedia.length > 0 ? (
                    <button
                      type="button"
                      className="mr-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-hop-forest transition hover:bg-hop-forest/10"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMediaExpanded(true);
                      }}
                    >
                      See all
                    </button>
                  ) : null
                }
              >
                {visualMedia.length ? (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {previewMedia.map((item) => (
                        <MediaThumb key={`${item.messageId}-${item.id}`} item={item} />
                      ))}
                    </div>
                  </>
                ) : galleryMedia.length > 0 ? (
                  <p className="py-2 text-center text-xs text-hop-slate">Voice messages and files are in the gallery.</p>
                ) : (
                  <p className="py-2 text-center text-xs text-hop-slate">No shared media yet.</p>
                )}
                {galleryMedia.length > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2 w-full text-sm text-hop-forest hover:bg-hop-forest/10 hover:text-hop-forest"
                    onClick={() => {
                      setMediaExpanded(true);
                    }}
                  >
                    See all ({galleryMedia.length})
                  </Button>
                ) : null}
              </SectionCard>
            </div>

            {/* SECTION 7 — Shared files */}
            {sharedFiles.length > 0 ? (
              <SectionCard title="Shared files" icon={FileText}>
                <div className="space-y-1.5">
                  {sharedFiles.slice(0, 6).map((item) => (
                    <div
                      key={`${item.messageId}-${item.id}`}
                      className="flex items-center gap-2 rounded-lg border border-hop-ink/10 bg-hop-paper px-2.5 py-2 transition hover:border-hop-forest/20 hover:bg-hop-forest/[0.03]"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-hop-forest" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-hop-ink">{item.fileName}</p>
                        <p className="text-xs text-hop-slate">
                          {formatFileSize(item.sizeBytes) || "File"} · {formatDate(item.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            ) : null}

            {/* SECTION 8 — Group settings */}
            {isGroup ? (
              <section className="overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-hop-paper"
                  onClick={() => setSettingsOpen((v) => !v)}
                >
                  <Shield className="h-3.5 w-3.5 text-hop-forest" />
                  <span className="flex-1 text-sm font-medium text-hop-ink">Group settings</span>
                  {settingsOpen ? <ChevronDown className="h-3.5 w-3.5 text-hop-slate" /> : <ChevronRight className="h-3.5 w-3.5 text-hop-slate" />}
                </button>
                <AnimatePresence initial={false}>
                  {settingsOpen ? (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden border-t border-hop-ink/10"
                    >
                      <div className="space-y-0.5 p-2">
                        {[
                          { label: "Notifications", onClick: onToggleMute },
                          { label: "Permissions & privacy", onClick: onOpenGroupSettings },
                          {
                            label: "Copy invite link",
                            onClick: () => {
                              const link = `${window.location.origin}/chat?c=${active.id}`;
                              void navigator.clipboard.writeText(link);
                              toast.success("Invite link copied");
                            },
                          },
                          {
                            label: "Export chat",
                            onClick: () => toast.info("Export coming soon"),
                          },
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-hop-slate transition hover:bg-hop-paper hover:text-hop-ink"
                            onClick={item.onClick}
                          >
                            {item.label === "Copy invite link" ? <Link2 className="h-3.5 w-3.5" /> : null}
                            {item.label === "Export chat" ? <Download className="h-3.5 w-3.5" /> : null}
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </section>
            ) : null}

            {/* SECTION 9 — Danger zone */}
            <section className="rounded-xl border border-hop-ink/10 bg-hop-white p-2">
              <p className="mb-1.5 px-1 text-sm font-medium text-hop-ink">Danger zone</p>
              <div className="space-y-0.5">
                {canLeaveGroup ? (
                  <button
                    type="button"
                    disabled={detailsMemberBusy}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-hop-slate transition hover:bg-red-500/[0.06] hover:text-red-600"
                    onClick={onLeaveGroup}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Leave group
                  </button>
                ) : null}
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-hop-slate transition hover:bg-red-500/[0.06] hover:text-red-600"
                  onClick={onArchiveChat}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Archive chat
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-hop-slate transition hover:bg-hop-paper hover:text-hop-ink"
                  onClick={() => toast.info("Clear history coming soon")}
                >
                  Clear history
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Full media gallery modal */}
      <AnimatePresence>
        {mediaExpanded ? (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-hop-ink/40"
              onClick={() => setMediaExpanded(false)}
              aria-label="Close media gallery"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="shared-media-gallery-title"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed left-1/2 top-1/2 z-[101] flex max-h-[min(85vh,720px)] w-[min(920px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-hop-ink/10 px-5 py-4">
                <div>
                  <h3 id="shared-media-gallery-title" className="font-display text-lg font-bold tracking-tight text-hop-ink">
                    Shared media
                  </h3>
                  <p className="mt-0.5 text-sm text-hop-slate">
                    {displayName} · {galleryMedia.length} item{galleryMedia.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" className="rounded-full text-hop-slate" onClick={() => setMediaExpanded(false)} aria-label="Close">
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <ChatMediaGallery items={galleryMedia} />
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      {/* Group photo preview modal */}
      <AnimatePresence>
        {iconPreviewOpen && pendingIconPreview ? (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-hop-ink/40"
              onClick={closeIconPreview}
              aria-label="Close photo preview"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="group-photo-preview-title"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed left-1/2 top-1/2 z-[101] w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-hop-ink/10 px-5 py-4">
                <div>
                  <h3 id="group-photo-preview-title" className="font-display text-lg font-bold text-hop-ink">
                    Set profile picture
                  </h3>
                  <p className="mt-0.5 text-sm text-hop-slate">Preview before saving</p>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" onClick={closeIconPreview} aria-label="Close">
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex flex-col items-center gap-4 p-5">
                <div className="overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-paper">
                  <img
                    src={pendingIconPreview}
                    alt="Group photo preview"
                    className="h-56 w-56 object-cover"
                  />
                </div>
                {pendingIconFile ? (
                  <p className="max-w-full truncate text-sm text-hop-slate">{pendingIconFile.name}</p>
                ) : null}
                <div className="flex w-full gap-2">
                  <Button type="button" variant="ghost" className="flex-1" disabled={profileSaving} onClick={closeIconPreview}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    className="flex-1 bg-hop-forest hover:bg-hop-forest"
                    disabled={profileSaving || !pendingIconFile}
                    onClick={() => pendingIconFile && void uploadGroupIcon(pendingIconFile)}
                  >
                    {profileSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Set profile picture"}
                  </Button>
                </div>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      {/* Full-size profile picture viewer */}
      <AnimatePresence>
        {iconViewOpen && avatarSrc ? (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-hop-ink/40"
              onClick={() => setIconViewOpen(false)}
              aria-label="Close profile picture"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="profile-picture-view-title"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed left-1/2 top-1/2 z-[101] flex max-h-[min(90vh,680px)] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white shadow-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-hop-ink/10 px-5 py-4">
                <div className="min-w-0">
                  <h3 id="profile-picture-view-title" className="truncate font-display text-lg font-bold text-hop-ink">
                    {displayName}
                  </h3>
                  <p className="text-sm text-hop-slate">Profile picture</p>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setIconViewOpen(false)} aria-label="Close">
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-5">
                <div className="flex max-h-[min(60vh,480px)] w-full items-center justify-center overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-paper">
                  <img src={avatarSrc} alt={displayName} className="max-h-[min(60vh,480px)] max-w-full object-contain" />
                </div>
                {canEditGroupProfile ? (
                  <div className="flex w-full gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1"
                      onClick={() => {
                        setIconViewOpen(false);
                        iconInputRef.current?.click();
                      }}
                    >
                      Change photo
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1 text-red-600 hover:bg-red-500/10 hover:text-red-700"
                      onClick={() => {
                        setIconViewOpen(false);
                        void removeGroupIcon();
                      }}
                    >
                      Remove photo
                    </Button>
                  </div>
                ) : null}
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </>
  );
}
