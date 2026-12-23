import { initials } from "@/lib/ui-helpers";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  CheckSquare,
  ChevronDown,
  FolderKanban,
  Hash,
  Inbox,
  ListTodo,
  Megaphone,
  MessagesSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Square,
  Trash2,
  X,
  MoreVertical,
} from "lucide-react";
import { ChatConversationRow } from "@/components/chat/chat-conversation-row";
import { ChatSearchPanel } from "@/components/chat/chat-search-panel";
import { ChatCreateGroupModal } from "@/components/chat/chat-create-group-modal";
import { ChatForwardDialog } from "@/components/chat/chat-forward-dialog";
import { ChatThreadPanel } from "@/components/chat/chat-thread-panel";
import { ChatComposeExtras } from "@/components/chat/chat-compose-extras";
import { ChatCreateTaskFromMessageModal } from "@/components/chat/chat-create-task-from-message-modal";
import { ChatGroupSettingsModal } from "@/components/chat/chat-group-settings-modal";
import { ChatAdminPanel } from "@/components/chat/chat-admin-panel";
import { ChatInfoSidebar } from "@/components/chat/chat-info-sidebar";
import { type GalleryMediaItem } from "@/components/chat/chat-media-gallery";
import { ChatMessageAttachment } from "@/components/chat/chat-message-attachment";
import { ChatMessageRow } from "@/components/chat/chat-message-row";
import { ChatMessageInfoPanel, type MessageInfoPayload } from "@/components/chat/chat-message-info-panel";
import { ChatModal } from "@/components/chat/chat-modal";
import { ChatSeenByModal } from "@/components/chat/chat-seen-by-modal";
import { ChatVoiceRecorder } from "@/components/chat/chat-voice-recorder";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { formatDate, formatDateTime, formatTime } from "@/lib/datetime";
import { uploadChatFile } from "@/lib/chat/upload";
import { matchesConversationSearch, partitionChats, sortConversations } from "@/lib/chat/conversation-list";
import type { ChatSearchResults } from "@/lib/chat/search-types";
import { isCustomGroup, canManageChatGroup, canLeaveChatGroup, canPostInChat, canEditGroupProfile, isMemberManagedChannel, isProjectChannel, isAnnouncementChannel, type ChatMemberRole } from "@/lib/chat/groups";
import { bindChatSocket, emitTyping, joinConversation, leaveConversation } from "@/lib/chat/socket";
import {
  filterMentionCandidates,
  getMentionQuery,
  primaryMentionHandle,
  renderMessageWithMentions,
  type MentionableUser,
} from "@/lib/chat/mentions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/page-shell";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type ChatListFilter = "all" | "unread" | "groups" | "archived";

const CHAT_LIST_FILTERS: Array<{ id: ChatListFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "groups", label: "Groups" },
  { id: "archived", label: "Archived" },
];

/** Same window as message edit — delete-for-everyone for your own messages. */
const MESSAGE_ACTION_WINDOW_MS = 15 * 60 * 1000;

type ChatUser = { id: string; fullName: string; email: string; role: string; online?: boolean; avatarPath?: string | null };
type Conversation = {
  id: string;
  type: "CHANNEL" | "DM" | "INBOX";
  name: string;
  slug: string | null;
  projectId?: string | null;
  postPolicy?: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
  description?: string | null;
  iconUrl?: string | null;
  unreadCount: number;
  lastMessagePreview: string | null;
  lastMessageAt?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
  isMuted?: boolean;
  peer?: { userId: string; user: ChatUser } | null;
  online?: boolean;
  members?: Array<{ userId: string; memberRole?: ChatMemberRole; user: ChatUser; lastReadAt?: string | null }>;
};
type ChatMessage = {
  id: string;
  conversationId: string | null;
  senderId: string;
  body: string;
  messageType: string;
  replyToId: string | null;
  threadRootId?: string | null;
  threadReplyCount?: number;
  replyTo: { id: string; body: string; senderFullName: string } | null;
  editedAt: string | null;
  isPinned: boolean;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  sender: { fullName: string; avatarPath?: string | null };
  reactions: Array<{ userId: string; emoji: string; fullName?: string }>;
  attachments: Array<{ id: string; fileName: string; storagePath: string; mimeType: string; sizeBytes?: number }>;
  receiptStatus?: { recipientCount: number; deliveredCount: number; seenCount: number };
  isStarred?: boolean;
  deletedAt?: string | null;
};

function ChatHeaderAvatar({ conv }: { conv: Conversation }) {
  const label = conv.type === "DM" ? conv.peer?.user.fullName ?? "Chat" : conv.name;
  const channelIconSrc = conv.iconUrl ? apiUrl(conv.iconUrl) : null;
  const dmIconSrc = conv.peer?.user.avatarPath ? apiUrl(`/api/profile/avatar/${conv.peer.user.avatarPath}`) : null;
  const iconSrc = conv.type === "DM" ? dmIconSrc : conv.type === "CHANNEL" ? channelIconSrc : null;

  const fallback =
    conv.type === "INBOX" ? (
      <Inbox className="h-4 w-4 text-white" aria-hidden />
    ) : conv.type === "CHANNEL" && !channelIconSrc ? (
      isProjectChannel(conv.slug) ? (
        <FolderKanban className="h-4 w-4 text-white" aria-hidden />
      ) : isAnnouncementChannel(conv.slug, conv.postPolicy) ? (
        <Megaphone className="h-4 w-4 text-white" aria-hidden />
      ) : (
        <Hash className="h-4 w-4" />
      )
    ) : (
      initials(label)
    );

  return (
    <Avatar
      key={`${conv.id}:${iconSrc ?? "fallback"}`}
      size="lg"
      className="h-10 w-10 shrink-0 rounded-full"
    >
      {iconSrc ? <AvatarImage src={iconSrc} alt={label} className="object-cover" /> : null}
      <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{fallback}</AvatarFallback>
    </Avatar>
  );
}

/** Shared height for left / center / right column headers so borders align. */
const CHAT_PANEL_HEADER =
  "flex shrink-0 items-center border-b border-hop-ink/10 bg-hop-white h-[60px] min-h-[60px]";

const CHAT_SECTION_LABEL = "px-3 pt-3 pb-1 text-xs font-medium text-hop-slate";

function chatPillClass(active: boolean) {
  return cn(
    "inline-flex h-8 max-lg:h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
    active
      ? "border-hop-forest bg-hop-forest text-white"
      : "border-hop-ink/10 bg-hop-white text-hop-ink hover:border-hop-forest/30",
  );
}

export function ChatWorkspace() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [meId, setMeId] = useState("");
  const [meName, setMeName] = useState("");
  const [meAvatar, setMeAvatar] = useState<string | null>(null);
  const [meRole, setMeRole] = useState("EMPLOYEE");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contacts, setContacts] = useState<ChatUser[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<ChatSearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<ChatListFilter>("all");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const globalSearchActive = search.trim().length >= 2;
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<ChatMessage["replyTo"]>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [forwardMsg, setForwardMsg] = useState<{ id: string } | null>(null);
  const [bulkForwardOpen, setBulkForwardOpen] = useState(false);
  const [createTaskFrom, setCreateTaskFrom] = useState<{ id: string; body: string } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ name: string; progress: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [sending, setSending] = useState(false);
  const [mentionAnchor, setMentionAnchor] = useState<{ start: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [totalUnread, setTotalUnread] = useState(0);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [threadRootId, setThreadRootId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ChatMessage[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<{ ids: string[]; canDeleteForEveryone: boolean } | null>(
    null,
  );
  const [messageInfo, setMessageInfo] = useState<MessageInfoPayload | null>(null);
  const [messageInfoOpen, setMessageInfoOpen] = useState(false);
  const [messageInfoLoading, setMessageInfoLoading] = useState(false);
  const [seenByOpen, setSeenByOpen] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [detailsAddUserId, setDetailsAddUserId] = useState("");
  const [detailsMemberBusy, setDetailsMemberBusy] = useState(false);
  /** Right "Contact info" column — hidden by default; toggled from middle header (desktop-style). */
  const [detailsOpen, setDetailsOpen] = useState(false);
  const messageScrollerRef = useRef<HTMLDivElement>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const mentionItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIdRef = useRef<string | null>(activeId);
  const meIdRef = useRef("");
  const threadRootIdRef = useRef<string | null>(threadRootId);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightDismissRef = useRef<(() => void) | null>(null);
  activeIdRef.current = activeId;
  meIdRef.current = meId;
  threadRootIdRef.current = threadRootId;

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const typingStatusLabel = useMemo(() => {
    if (!typingUserIds.length) return null;
    const names = typingUserIds.map((userId) => {
      if (active?.type === "DM" && active.peer?.userId === userId) {
        return active.peer.user.fullName;
      }
      const member = active?.members?.find((m) => m.userId === userId);
      if (member) return member.user.fullName;
      return contacts.find((c) => c.id === userId)?.fullName ?? "Someone";
    });
    if (names.length === 1) return `${names[0]} is typing…`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are typing…`;
  }, [typingUserIds, active, contacts]);
  const myMemberRole = active?.members?.find((m) => m.userId === meId)?.memberRole ?? null;

  const clearHighlightDismissListener = useCallback(() => {
    if (highlightDismissRef.current) {
      document.removeEventListener("click", highlightDismissRef.current, true);
      highlightDismissRef.current = null;
    }
  }, []);

  const jumpToQuotedMessage = useCallback(
    (messageId: string) => {
      const el = document.getElementById(`chat-msg-${messageId}`);
      if (!el) {
        toast.error("Original message is not loaded in this view");
        return;
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightMessageId(messageId);
      clearHighlightDismissListener();
      const dismiss = () => {
        setHighlightMessageId(null);
        clearHighlightDismissListener();
      };
      highlightDismissRef.current = dismiss;
      window.setTimeout(() => {
        document.addEventListener("click", dismiss, true);
      }, 0);
    },
    [clearHighlightDismissListener],
  );

  useEffect(() => () => clearHighlightDismissListener(), [clearHighlightDismissListener]);

  useEffect(() => {
    setHighlightMessageId(null);
    clearHighlightDismissListener();
  }, [activeId, clearHighlightDismissListener]);

  const scheduleTypingPulse = useCallback((conversationId: string) => {
    emitTyping(conversationId, true);
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => emitTyping(conversationId, false), 2500);
  }, []);

  const stopTyping = useCallback((conversationId: string | null) => {
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (conversationId) emitTyping(conversationId, false);
  }, []);

  const canPostActive = active ? canPostInChat(active, meRole, myMemberRole) : false;
  const canManageMembers =
    active?.type === "CHANNEL" && isMemberManagedChannel(active.slug, active.projectId, active.postPolicy)
      ? canManageChatGroup(active.slug, meRole, myMemberRole)
      : false;
  const canLeaveGroup =
    active?.type === "CHANNEL"
      ? canLeaveChatGroup(active.slug, active.projectId, active.postPolicy)
      : false;
  const canEditGroupProfileActive =
    active?.type === "CHANNEL"
      ? canEditGroupProfile(active.slug, active.projectId, active.postPolicy)
      : false;
  const detailAvailableMembers = useMemo(() => {
    if (!active?.members?.length) return contacts;
    const memberIds = new Set(active.members.map((m) => m.userId));
    return contacts.filter((c) => !memberIds.has(c.id));
  }, [active?.members, contacts]);

  const galleryMedia = useMemo((): GalleryMediaItem[] => {
    const seen = new Set<string>();
    return messages.flatMap((m) => {
      const deleted = Boolean(m.deletedAt) || Boolean(m.metadata?.deletedForEveryone);
      if (deleted) return [];
      return m.attachments.flatMap((a) => {
        if (seen.has(a.id)) return [];
        seen.add(a.id);
        return [
          {
            ...a,
            messageId: m.id,
            messageType: m.messageType,
            createdAt: m.createdAt,
          },
        ];
      });
    });
  }, [messages]);

  const forwardTargets = useMemo(
    () =>
      conversations
        .filter((c) => c.id !== activeId && c.type !== "INBOX")
        .map((c) => ({
          id: c.id,
          label: c.type === "DM" ? c.peer?.user.fullName ?? c.name : c.name,
          type: c.type,
        })),
    [conversations, activeId],
  );

  const mentionUsers = useMemo((): MentionableUser[] => {
    if (active?.members?.length) {
      return active.members.map((m) => ({
        id: m.userId,
        fullName: m.user.fullName,
        email: m.user.email,
        avatarPath: m.user.avatarPath ?? null,
      }));
    }
    return contacts.map((c) => ({
      id: c.id,
      fullName: c.fullName,
      email: c.email,
      avatarPath: c.avatarPath ?? null,
    }));
  }, [active, contacts]);

  const mentionSuggestions = useMemo(() => {
    if (!mentionAnchor) return [];
    return filterMentionCandidates(mentionAnchor.query, mentionUsers, meId);
  }, [mentionAnchor, mentionUsers, meId]);

  const mentionPickerOpen = Boolean(mentionAnchor && mentionSuggestions.length > 0);

  useEffect(() => {
    setMentionIndex(0);
    mentionItemRefs.current = [];
  }, [mentionAnchor?.start, mentionAnchor?.query, mentionSuggestions.length]);

  useEffect(() => {
    mentionItemRefs.current[mentionIndex]?.scrollIntoView({ block: "nearest" });
  }, [mentionIndex, mentionSuggestions.length]);

  const appendMessage = useCallback((list: ChatMessage[], message: ChatMessage) => {
    if (list.some((m) => m.id === message.id)) return list;
    return [...list, message];
  }, []);

  const isWithinEditWindow = useCallback((createdAt: string) => {
    const created = new Date(createdAt).getTime();
    if (Number.isNaN(created)) return false;
    return Date.now() - created <= MESSAGE_ACTION_WINDOW_MS;
  }, []);

  const canDeleteForEveryone = useCallback(
    (msg: ChatMessage) => {
      if (msg.senderId === meId) return isWithinEditWindow(msg.createdAt);
      return meRole === "ADMIN";
    },
    [meId, meRole, isWithinEditWindow],
  );

  const canDeleteSelectionForEveryone = useCallback(
    (ids: string[]) =>
      ids.every((id) => {
        const msg =
          messages.find((m) => m.id === id) ??
          threadMessages.find((m) => m.id === id);
        return msg ? canDeleteForEveryone(msg) : false;
      }),
    [messages, threadMessages, canDeleteForEveryone],
  );

  const patchMessageInViews = useCallback((message: ChatMessage) => {
    setMessages((list) => list.map((m) => (m.id === message.id ? message : m)));
    setThreadMessages((list) => list.map((m) => (m.id === message.id ? message : m)));
  }, []);

  const loadThreadMessages = useCallback(async (conversationId: string, rootId: string) => {
    const { body } = await apiJson<{ messages: ChatMessage[] }>(
      `/api/chat/messages/thread?conversationId=${encodeURIComponent(conversationId)}&rootMessageId=${encodeURIComponent(rootId)}`,
      { credentials: "include" },
    );
    if (body.success && body.data) {
      const data = body.data as { messages?: ChatMessage[] };
      setThreadMessages(data.messages ?? []);
    }
  }, []);

  const openThread = useCallback(
    async (rootId: string) => {
      if (!activeId) return;
      setThreadRootId(rootId);
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("c", activeId);
        next.set("thread", rootId);
        return next;
      });
      await loadThreadMessages(activeId, rootId);
    },
    [activeId, loadThreadMessages, setParams],
  );

  const closeThread = useCallback(() => {
    setThreadRootId(null);
    setThreadMessages([]);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("thread");
      return next;
    });
  }, [setParams]);

  const archivedView = listFilter === "archived";

  const loadAll = useCallback(async () => {
    const convQs = archivedView ? "?archived=1" : "";
    const [meRes, convRes, contactsRes] = await Promise.all([
      apiFetch("/api/auth/me", { credentials: "include" }),
      apiFetch(`/api/chat/conversations${convQs}`, { credentials: "include", cache: "no-store" }),
      apiFetch("/api/chat/contacts", { credentials: "include", cache: "no-store" }),
    ]);
    const me = await meRes.json();
    const conv = await convRes.json();
    const cont = await contactsRes.json();
    if (me?.success) {
      setMeId(me.data.id);
      setMeName(me.data.fullName ?? "");
      setMeAvatar(me.data.avatarUrl ?? null);
      setMeRole(me.data.role ?? "EMPLOYEE");
    }
    if (conv?.success) {
      setConversations(conv.data.conversations);
      setTotalUnread(conv.data.totalUnread);
    }
    if (cont?.success) setContacts(cont.data);
  }, [archivedView]);

  const updateConvPrefs = useCallback(
    async (
      conversationId: string,
      patch: { isPinned?: boolean; isArchived?: boolean; muteHours?: number | null },
    ) => {
      const payload: Record<string, unknown> = {};
      if (patch.isPinned !== undefined) payload.isPinned = patch.isPinned;
      if (patch.isArchived !== undefined) payload.isArchived = patch.isArchived;
      if (patch.muteHours !== undefined) {
        if (patch.muteHours === null) payload.mutedUntil = null;
        else payload.muteHours = patch.muteHours;
      }
      const { body } = await apiJson<{ conversation: Conversation; totalUnread: number }>(
        `/api/chat/conversations/${conversationId}/preferences`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        },
      );
      if (body.success) {
        setTotalUnread(body.data?.totalUnread ?? 0);
        if (patch.isArchived && activeId === conversationId) {
          setActiveId(null);
          setParams({});
          setMessages([]);
          closeThread();
        }
        await loadAll();
        toast.success("Updated");
      } else {
        toast.error(body.message ?? "Update failed");
      }
    },
    [activeId, closeThread, loadAll, setParams],
  );

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const scroller = messageScrollerRef.current;
    if (scroller) {
      // flex-col-reverse: scrollTop 0 is the latest messages (bottom)
      scroller.scrollTo({ top: 0, behavior });
    }
    setShowScrollToBottom(false);
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    const { body } = await apiJson<{ messages: ChatMessage[] }>(
      `/api/chat/messages?conversationId=${encodeURIComponent(conversationId)}`,
    );
    if (body.success && body.data) {
      const raw = body.data as { messages?: ChatMessage[] } | ChatMessage[] | undefined;
      const list = Array.isArray(raw) ? raw : raw?.messages ?? [];
      setMessages(list);
    }
    await loadAll();
  }, [loadAll]);

  const selectConv = useCallback(
    async (id: string, opts?: { messageId?: string; threadRootId?: string }) => {
      const conv = conversations.find((c) => c.id === id);
      if (conv?.type === "INBOX") {
        navigate("/inbox");
        return;
      }
      if (activeId) leaveConversation(activeId);
      if (!opts?.threadRootId) closeThread();
      setMessages([]);
      setShowScrollToBottom(false);
      setActiveId(id);
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("c", id);
        if (opts?.messageId) next.set("m", opts.messageId);
        else next.delete("m");
        if (opts?.threadRootId) next.set("thread", opts.threadRootId);
        else if (!opts?.threadRootId) next.delete("thread");
        next.delete("tab");
        return next;
      });
      joinConversation(id);
      await loadMessages(id);
      if (opts?.threadRootId) {
        setThreadRootId(opts.threadRootId);
        await loadThreadMessages(id, opts.threadRootId);
      }
      if (opts?.messageId) setHighlightMessageId(opts.messageId);
    },
    [activeId, closeThread, conversations, loadMessages, loadThreadMessages, navigate, setParams],
  );

  const clearActiveConversation = useCallback(() => {
    const id = activeIdRef.current;
    if (id) leaveConversation(id);
    setActiveId(null);
    setMessages([]);
    setDraft("");
    setReplyTo(null);
    setEditingId(null);
    setSelectionMode(false);
    setSelectedMessageIds([]);
    setDetailsOpen(false);
    closeThread();
  }, [closeThread]);

  const clearGlobalSearch = useCallback(() => {
    setSearch("");
    setSearchResults(null);
    setSearchLoading(false);
  }, []);

  const openDm = async (userId: string) => {
    const { body } = await apiJson<Conversation>("/api/chat/conversations/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId }),
    });
    if (body.success && body.data) {
      await loadAll();
      await selectConv(body.data.id);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setDetailsOpen(false);
    setMessageInfoOpen(false);
    setMessageInfo(null);
    setMessageInfoLoading(false);
  }, [activeId]);

  useEffect(() => {
    if (!globalSearchActive) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    const q = search.trim();
    const timer = setTimeout(() => {
      void (async () => {
        setSearchLoading(true);
        const { body } = await apiJson<ChatSearchResults>(
          `/api/chat/search?q=${encodeURIComponent(q)}`,
          { credentials: "include" },
        );
        setSearchLoading(false);
        if (body.success && body.data) setSearchResults(body.data);
        else setSearchResults({ messages: [], media: [], people: [], channels: [] });
      })();
    }, 300);
    return () => clearTimeout(timer);
  }, [search, globalSearchActive]);

  useEffect(() => {
    const messageId = params.get("m");
    if (!messageId) return;
    const scrollTimer = setTimeout(() => jumpToQuotedMessage(messageId), 200);
    return () => clearTimeout(scrollTimer);
  }, [messages, threadMessages, params, jumpToQuotedMessage]);

  useEffect(() => {
    return bindChatSocket({
      onMessage: ({ conversationId, message }) => {
        if (conversationId !== activeIdRef.current) return;
        const msg = message as ChatMessage;
        if (msg.threadRootId) {
          const rootId = msg.threadRootId;
          if (threadRootIdRef.current === rootId) {
            setThreadMessages((m) => appendMessage(m, msg));
          }
          setMessages((list) =>
            list.map((m) =>
              m.id === rootId ? { ...m, threadReplyCount: (m.threadReplyCount ?? 0) + 1 } : m,
            ),
          );
        } else {
          setMessages((m) => appendMessage(m, msg));
        }
        if (msg.senderId !== meIdRef.current) {
          void apiFetch(`/api/chat/messages/${msg.id}/delivered`, { method: "POST", credentials: "include" });
        }
        void loadAll();
      },
      onReceipt: ({ messageId, receiptStatus }) => {
        const patch = (list: ChatMessage[]) =>
          list.map((m) => (m.id === messageId ? { ...m, receiptStatus } : m));
        setMessages(patch);
        setThreadMessages(patch);
      },
      onReaction: ({ message }) => {
        const msg = message as ChatMessage;
        if (msg.conversationId !== activeIdRef.current) return;
        patchMessageInViews(msg);
      },
      onUpdated: ({ message }) => {
        const msg = message as ChatMessage;
        if (msg.conversationId !== activeIdRef.current) return;
        patchMessageInViews(msg);
      },
      onDeleted: ({ messageId }) => {
        setMessages((list) => list.filter((m) => m.id !== messageId));
        setThreadMessages((list) => list.filter((m) => m.id !== messageId));
        if (messageId === threadRootIdRef.current) closeThread();
      },
      onRead: ({ conversationId, userId, lastReadAt }) => {
        // Update tick state by refreshing conversation member read timestamps.
        setConversations((list) =>
          list.map((c) => {
            if (c.id !== conversationId) return c;
            if (!c.members?.length) return c;
            return {
              ...c,
              members: c.members.map((m) => (m.userId === userId ? { ...m, lastReadAt } : m)),
            };
          }),
        );
      },
      onTyping: ({ conversationId, userId, typing }) => {
        if (conversationId !== activeIdRef.current) return;
        if (userId === meIdRef.current) return;
        setTypingUserIds((ids) => {
          const next = new Set(ids);
          if (typing) next.add(userId);
          else next.delete(userId);
          return [...next];
        });
      },
      onInbox: () => {
        void loadAll();
      },
    });
  }, [appendMessage, closeThread, loadAll, patchMessageInViews]);

  useEffect(() => {
    const c = params.get("c");
    const tab = params.get("tab");
    const thread = params.get("thread");
    const m = params.get("m");
    const user = params.get("user");

    if (tab === "inbox") {
      navigate("/inbox", { replace: true });
      return;
    }

    if (user) {
      void openDm(user);
      return;
    }

    if (c && conversations.length && activeId !== c && (m || thread)) {
      void selectConv(c, { messageId: m ?? undefined, threadRootId: thread ?? undefined });
      return;
    }

    if (thread && activeId && thread !== threadRootId) {
      setThreadRootId(thread);
      void loadThreadMessages(activeId, thread);
    }
    if (!thread && threadRootId) {
      setThreadRootId(null);
      setThreadMessages([]);
    }
  }, [params, conversations.length, activeId, selectConv, threadRootId, loadThreadMessages]);

  useEffect(() => {
    const openId = (location.state as { openConversationId?: string } | null)?.openConversationId;
    if (!openId || !conversations.some((x) => x.id === openId)) return;
    if (activeIdRef.current === openId) return;
    void selectConv(openId);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [conversations, location.pathname, location.search, location.state, navigate, selectConv]);

  useEffect(() => {
    const c = params.get("c");
    const m = params.get("m");
    const thread = params.get("thread");
    const user = params.get("user");
    const openId = (location.state as { openConversationId?: string } | null)?.openConversationId;
    if (c && !m && !thread && !user && !openId) {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("c");
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- strip stale ?c= once on mount
  }, []);

  useEffect(() => {
    const scroller = messageScrollerRef.current;
    if (!scroller || !activeId) return;
    setShowScrollToBottom(scroller.scrollTop > 140);
  }, [messages, typingUserIds, activeId]);

  useEffect(() => {
    setTypingUserIds([]);
    return () => {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    };
  }, [activeId]);

  useEffect(() => {
    const scroller = messageScrollerRef.current;
    if (!scroller) return;
    const onScroll = () => {
      setShowScrollToBottom(scroller.scrollTop > 140);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [activeId]);

  useEffect(() => {
    if (!threadRootId) return;
    threadScrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threadMessages, threadRootId]);

  function closeMentionPicker() {
    setMentionAnchor(null);
    setMentionIndex(0);
  }

  function syncMentionAnchor(value: string, cursor: number) {
    const mention = getMentionQuery(value, cursor);
    setMentionAnchor(mention ? { start: mention.start, query: mention.query } : null);
  }

  function selectMention(user: MentionableUser) {
    if (!mentionAnchor) return;
    const handle = primaryMentionHandle(user);
    const el = draftRef.current;
    const cursor = el?.selectionStart ?? draft.length;
    const before = draft.slice(0, mentionAnchor.start);
    const after = draft.slice(cursor);
    const next = `${before}@${handle} ${after}`;
    setDraft(next);
    closeMentionPicker();
    requestAnimationFrame(() => {
      const pos = before.length + handle.length + 2;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  }

  async function sendMessage() {
    if (sending || !draft.trim() || !activeId) return;
    const text = draft.trim();
    setDraft("");
    closeMentionPicker();
    const currentReplyToId = replyTo?.id ?? null;
    const currentThreadRootId = threadRootIdRef.current;
    setReplyTo(null);
    stopTyping(activeId);
    setSending(true);
    try {
      if (editingId) {
        const { body } = await apiJson<ChatMessage>(`/api/chat/messages/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ body: text }),
        });
        if (body.success && body.data) patchMessageInViews(body.data as ChatMessage);
        else toast.error(body.message ?? "Edit failed");
        setEditingId(null);
        return;
      }

      const { body } = await apiJson<ChatMessage>("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          body: text,
          conversationId: activeId,
          replyToId: currentReplyToId,
          threadRootId: currentThreadRootId,
        }),
      });
      if (body.success && body.data) {
        const msg = body.data as ChatMessage;
        if (msg.threadRootId) {
          if (threadRootIdRef.current === msg.threadRootId) {
            setThreadMessages((m) => appendMessage(m, msg));
          }
          setMessages((list) =>
            list.map((m) =>
              m.id === msg.threadRootId ? { ...m, threadReplyCount: (m.threadReplyCount ?? 0) + 1 } : m,
            ),
          );
        } else {
          setMessages((m) => appendMessage(m, msg));
        }
      } else toast.error(body.message ?? "Send failed");
    } finally {
      setSending(false);
    }
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    await sendMessage();
  }

  async function uploadFiles(files: FileList | File[]) {
    if (!activeId) return;
    const list = Array.from(files).filter((f) => f.size > 0);
    if (!list.length) return;

    for (const file of list) {
      setUploadProgress({ name: file.name, progress: 0 });
      try {
        const body = await uploadChatFile(
          file,
          activeId,
          (progress) => setUploadProgress({ name: file.name, progress }),
          { threadRootId: threadRootIdRef.current },
        );
        if (body.success && body.data) {
          const msg = body.data as ChatMessage;
          if (msg.threadRootId) {
            if (threadRootIdRef.current === msg.threadRootId) {
              setThreadMessages((m) => appendMessage(m, msg));
            }
            setMessages((list) =>
              list.map((m) =>
                m.id === msg.threadRootId ? { ...m, threadReplyCount: (m.threadReplyCount ?? 0) + 1 } : m,
              ),
            );
          } else {
            setMessages((m) => appendMessage(m, msg));
          }
        } else {
          toast.error(body.message ?? "Upload failed");
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
      }
    }
    setUploadProgress(null);
  }

  async function toggleReaction(msgId: string, emoji: string) {
    const res = await apiFetch(`/api/chat/messages/${msgId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ emoji }),
    });
    const json = await res.json();
    if (json.success && json.data) {
      patchMessageInViews(json.data as ChatMessage);
    }
  }

  function getMessageTickState(msg: { senderId: string; receiptStatus?: ChatMessage["receiptStatus"] }): "sent" | "delivered" | "seen" {
    if (msg.senderId !== meId) return "sent";
    const rs = msg.receiptStatus;
    if (!rs || rs.recipientCount === 0) return "sent";
    if (rs.seenCount >= rs.recipientCount) return "seen";
    if (rs.deliveredCount >= rs.recipientCount) return "delivered";
    return "sent";
  }

  async function toggleStar(msg: { id: string }) {
    const res = await apiFetch(`/api/chat/messages/${msg.id}/star`, { method: "POST", credentials: "include" });
    const json = await res.json();
    if (json.success && json.data?.message) {
      patchMessageInViews(json.data.message as ChatMessage);
      toast.success(json.data.isStarred ? "Starred" : "Unstarred");
    }
  }

  async function forwardMessage(msg: { id: string }, targetConversationId: string) {
    const { body } = await apiJson<ChatMessage>(`/api/chat/messages/${msg.id}/forward`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ conversationId: targetConversationId }),
    });
    if (body.success) {
      toast.success("Message forwarded");
      setForwardMsg(null);
      if (targetConversationId === activeId && body.data) {
        setMessages((m) => appendMessage(m, body.data!));
      }
    } else {
      toast.error(body.message ?? "Forward failed");
    }
  }

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Copy failed");
    }
  }

  async function toggleMessagePinned(msg: { id: string; isPinned: boolean }) {
    const { body } = await apiJson<ChatMessage>(`/api/chat/messages/${msg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ isPinned: !msg.isPinned }),
    });
    if (body.success && body.data) patchMessageInViews(body.data as ChatMessage);
    else toast.error(body.message ?? "Pin update failed");
  }

  async function deleteMessage(msgId: string, scope: "me" | "everyone") {
    const res = await apiFetch(`/api/chat/messages/${msgId}?scope=${scope}`, { method: "DELETE", credentials: "include" });
    const json = await res.json();
    if (json && json.success) {
      if (scope === "me") {
        setMessages((list) => list.filter((m) => m.id !== msgId));
        setThreadMessages((list) => list.filter((m) => m.id !== msgId));
        if (msgId === threadRootIdRef.current) closeThread();
      } else if (json.data?.message) {
        patchMessageInViews(json.data.message as ChatMessage);
      }
    } else {
      toast.error(json?.message ?? "Delete failed");
    }
  }

  async function deleteMany(messageIds: string[], scope: "me" | "everyone") {
    for (const id of messageIds) {
      await deleteMessage(id, scope);
    }
    setDeleteDialog(null);
    exitSelectionMode();
  }

  async function openMessageInfo(messageId: string) {
    setDetailsOpen(false);
    setMessageInfoOpen(true);
    setMessageInfoLoading(true);
    setMessageInfo(null);
    const { body } = await apiJson<MessageInfoPayload>(`/api/chat/messages/${messageId}/info`, { credentials: "include" });
    setMessageInfoLoading(false);
    if (body.success && body.data) {
      setMessageInfo(body.data);
      return;
    }
    setMessageInfo(null);
    toast.error(body.message ?? "Could not load message info");
  }

  function closeMessageInfo() {
    setMessageInfoOpen(false);
    setMessageInfo(null);
    setMessageInfoLoading(false);
  }

  async function openSeenBy(messageId: string) {
    setSeenByOpen(true);
    setMessageInfoLoading(true);
    setMessageInfo(null);
    const { body } = await apiJson<MessageInfoPayload>(`/api/chat/messages/${messageId}/info`, { credentials: "include" });
    setMessageInfoLoading(false);
    if (body.success && body.data) {
      setMessageInfo(body.data);
      return;
    }
    setMessageInfo(null);
    setSeenByOpen(false);
    toast.error(body.message ?? "Could not load read receipts");
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedMessageIds([]);
    setBulkForwardOpen(false);
  }

  function toggleMessageSelection(msgId: string) {
    setSelectionMode(true);
    setReactionPickerMsgId(null);
    setSelectedMessageIds((list) => {
      const next = list.includes(msgId) ? list.filter((id) => id !== msgId) : [...list, msgId];
      if (next.length === 0) setSelectionMode(false);
      return next;
    });
  }

  async function forwardMany(messageIds: string[], targetConversationId: string) {
    for (const id of messageIds) {
      await forwardMessage({ id }, targetConversationId);
    }
    exitSelectionMode();
  }

  const isGroupChat = active?.type === "CHANNEL" || (active?.members?.length ?? 0) > 2;

  const filteredConversations = useMemo(() => {
    if (globalSearchActive) return [];
    const q = search.trim();
    return sortConversations(
      conversations.filter((c) => {
        if (c.type === "INBOX" || !matchesConversationSearch(c, q)) return false;
        if (listFilter === "unread") return c.unreadCount > 0;
        if (listFilter === "groups") return c.type === "CHANNEL";
        return true;
      }),
    );
  }, [conversations, search, globalSearchActive, listFilter]);

  const { teamChannel, announcementChannels, projectChannels, customGroups, dms } = useMemo(
    () => partitionChats(filteredConversations),
    [filteredConversations],
  );

  const title = active?.type === "DM" ? active.peer?.user.fullName ?? "DM" : active?.name ?? "Workspace";

  const messagesForRender = useMemo(() => [...messages].reverse(), [messages]);

  async function addConversationMemberFromDetails() {
    if (!active || !detailsAddUserId || detailsMemberBusy || !canManageMembers) return;
    setDetailsMemberBusy(true);
    const { body } = await apiJson<{ members: Conversation["members"] }>(`/api/chat/conversations/${active.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId: detailsAddUserId }),
    });
    setDetailsMemberBusy(false);
    if (body.success) {
      setDetailsAddUserId("");
      await loadAll();
      if (activeId) await loadMessages(activeId);
      toast.success("Member added");
    } else {
      toast.error(body.message ?? "Could not add member");
    }
  }

  async function removeConversationMemberFromDetails(userId: string) {
    if (!active || detailsMemberBusy) return;
    const isSelf = userId === meId;
    if (!isSelf && !canManageMembers) return;
    setDetailsMemberBusy(true);
    const res = await apiFetch(`/api/chat/conversations/${active.id}/members/${userId}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json();
    setDetailsMemberBusy(false);
    if (json?.success) {
      if (isSelf || json.data?.left) {
        toast.success("Left group");
        clearActiveConversation();
        setParams({});
      } else {
        toast.success("Member removed");
      }
      await loadAll();
      if (!isSelf && activeId) await loadMessages(activeId);
    } else {
      toast.error(json?.message ?? (isSelf ? "Could not leave group" : "Could not remove member"));
    }
  }

  async function promoteConversationMemberFromDetails(userId: string, memberRole: ChatMemberRole) {
    if (!active || detailsMemberBusy || !canManageMembers) return;
    setDetailsMemberBusy(true);
    const { body } = await apiJson<{ members: Conversation["members"] }>(
      `/api/chat/conversations/${active.id}/members/${userId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ memberRole }),
      },
    );
    setDetailsMemberBusy(false);
    if (body.success) {
      await loadAll();
      toast.success(`Member updated to ${memberRole.toLowerCase()}`);
    } else {
      toast.error(body.message ?? "Could not update member role");
    }
  }

  function jumpToMessage(messageId: string) {
    setDetailsOpen(false);
    jumpToQuotedMessage(messageId);
  }

  const rowHandlers = {
    onSelect: selectConv,
    onPin: (id: string, pinned: boolean) => void updateConvPrefs(id, { isPinned: pinned }),
    onArchive: (id: string, archived: boolean) => void updateConvPrefs(id, { isArchived: archived }),
    onMute: (id: string, muteHours: number | null) => void updateConvPrefs(id, { muteHours }),
  };

  return (
    <>
    <ChatCreateTaskFromMessageModal
      open={Boolean(createTaskFrom)}
      messageId={createTaskFrom?.id ?? null}
      defaultTitle={
        createTaskFrom
          ? createTaskFrom.body.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 191) ?? createTaskFrom.body.slice(0, 191)
          : ""
      }
      contacts={contacts}
      myUserId={meId}
      onClose={() => setCreateTaskFrom(null)}
      onCreated={() => {
        setCreateTaskFrom(null);
        void loadAll();
        if (activeId) void loadMessages(activeId);
        if (threadRootId && activeId) void loadThreadMessages(activeId, threadRootId);
      }}
    />
    <ChatForwardDialog
      open={Boolean(forwardMsg) || bulkForwardOpen}
      targets={forwardTargets}
      onClose={() => {
        setForwardMsg(null);
        setBulkForwardOpen(false);
      }}
      onSelect={(id: string) => {
        if (bulkForwardOpen && selectedMessageIds.length > 0) {
          void forwardMany(selectedMessageIds, id);
          return;
        }
        if (forwardMsg) void forwardMessage(forwardMsg, id);
      }}
    />
    <ChatCreateGroupModal
      open={createGroupOpen}
      contacts={contacts}
      onClose={() => setCreateGroupOpen(false)}
      onCreated={async (conv) => {
        await loadAll();
        await selectConv(conv.id);
      }}
    />
    <ChatAdminPanel
      open={adminPanelOpen}
      onClose={() => setAdminPanelOpen(false)}
      onRefresh={() => void loadAll()}
    />
    <ChatGroupSettingsModal
      open={groupSettingsOpen}
      conversation={active}
      meId={meId}
      platformRole={meRole}
      contacts={contacts}
      onClose={() => setGroupSettingsOpen(false)}
      onUpdated={async () => {
        await loadAll();
      }}
      onLeft={async () => {
        setActiveId(null);
        setParams({});
        setMessages([]);
        await loadAll();
      }}
    />
    {seenByOpen ? (
      <ChatSeenByModal
        open={seenByOpen}
        loading={messageInfoLoading}
        recipients={messageInfo?.recipients ?? []}
        seenCount={messageInfo?.receiptStatus.seenCount ?? 0}
        deliveredCount={messageInfo?.receiptStatus.deliveredCount ?? 0}
        onClose={() => {
          setSeenByOpen(false);
          setMessageInfo(null);
        }}
      />
    ) : null}
    <ChatModal
      open={Boolean(deleteDialog)}
      onClose={() => setDeleteDialog(null)}
      title={`Delete message${(deleteDialog?.ids.length ?? 0) > 1 ? "s" : ""}`}
      description="Choose how these messages should be removed."
      className="max-w-sm sm:max-w-sm"
    >
      {deleteDialog ? (
        <div className="space-y-2 p-5">
          <Button type="button" variant="ghost" className="w-full justify-start" onClick={() => void deleteMany(deleteDialog.ids, "me")}>
            Delete for me
          </Button>
          {deleteDialog.canDeleteForEveryone ? (
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start"
              onClick={() => void deleteMany(deleteDialog.ids, "everyone")}
            >
              Delete for everyone
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => setDeleteDialog(null)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </ChatModal>
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      <div className={cn("shrink-0 lg:hidden", activeId && "hidden")}>
        <PageHeader
          title="Chat"
          description={`${conversations.filter((c) => c.type !== "INBOX").length} conversation${conversations.filter((c) => c.type !== "INBOX").length === 1 ? "" : "s"}`}
          className="flex-nowrap items-start"
        />
      </div>
    <div className="flex min-h-0 w-full flex-1 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white">
      {/* LEFT — chat list. On mobile, hide when a thread is open. */}
      <aside
        className={cn(
          "flex w-full shrink-0 flex-col border-hop-ink/10 bg-hop-white lg:w-[340px] lg:border-r",
          activeId ? "hidden lg:flex" : "flex",
        )}
      >
        <div className="border-b border-hop-ink/10 px-3 py-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
              <Input
                ref={searchInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chats and people"
                aria-label="Search chats and people"
                className="h-10 rounded-xl pl-9"
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    className="h-10 w-10 shrink-0 bg-hop-forest text-white hover:bg-hop-forest/90"
                    aria-label="New chat or group"
                    title="New chat or group"
                  />
                }
              >
                <Plus className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => searchInputRef.current?.focus()}>
                  New chat
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setCreateGroupOpen(true)}>New group</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="hop-scrollbar-hidden mt-3 flex flex-nowrap gap-1.5 overflow-x-auto" role="group" aria-label="Filter chats">
            {CHAT_LIST_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={listFilter === f.id}
                onClick={() => setListFilter(f.id)}
                className={chatPillClass(listFilter === f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="hop-scrollbar-hidden flex-1 overflow-y-auto px-1 py-1">
          {globalSearchActive ? (
            <ChatSearchPanel
              query={search.trim()}
              loading={searchLoading}
              results={searchResults}
              onOpenMessage={(conversationId, messageId, threadRootId) => {
                clearGlobalSearch();
                void selectConv(conversationId, {
                  messageId,
                  threadRootId: threadRootId ?? undefined,
                });
              }}
              onOpenMedia={(conversationId, messageId) => {
                clearGlobalSearch();
                void selectConv(conversationId, { messageId });
              }}
              onOpenPerson={(userId) => {
                clearGlobalSearch();
                void openDm(userId);
              }}
              onOpenChannel={(conversationId) => {
                clearGlobalSearch();
                void selectConv(conversationId);
              }}
            />
          ) : null}
          {!globalSearchActive ? (
            <>
              {listFilter === "all" ? (
                <>
                  <p className={CHAT_SECTION_LABEL}>Channels</p>
                  {teamChannel ? (
                    <ChatConversationRow
                      key={teamChannel.id}
                      conv={teamChannel}
                      active={activeId === teamChannel.id}
                      icon={<Hash className="h-4 w-4 text-white" aria-hidden />}
                      {...rowHandlers}
                    />
                  ) : null}
                  {announcementChannels.length > 0 ? (
                    <p className={CHAT_SECTION_LABEL}>Announcements</p>
                  ) : null}
                  {announcementChannels.map((c) => (
                    <ChatConversationRow
                      key={c.id}
                      conv={c}
                      active={activeId === c.id}
                      icon={<Megaphone className="h-4 w-4 text-white" aria-hidden />}
                      {...rowHandlers}
                    />
                  ))}
                  {projectChannels.length > 0 ? (
                    <p className={CHAT_SECTION_LABEL}>Projects</p>
                  ) : null}
                  {projectChannels.map((c) => (
                    <ChatConversationRow
                      key={c.id}
                      conv={c}
                      active={activeId === c.id}
                      icon={<FolderKanban className="h-4 w-4 text-white" aria-hidden />}
                      {...rowHandlers}
                    />
                  ))}
                  {customGroups.length > 0 ? (
                    <p className={CHAT_SECTION_LABEL}>Groups</p>
                  ) : null}
                  {customGroups.map((c) => (
                    <ChatConversationRow key={c.id} conv={c} active={activeId === c.id} {...rowHandlers} />
                  ))}
                  <p className={CHAT_SECTION_LABEL}>Direct messages</p>
                  {dms.map((c) => (
                    <ChatConversationRow key={c.id} conv={c} active={activeId === c.id} {...rowHandlers} />
                  ))}
                </>
              ) : (
                <>
                  <p className={CHAT_SECTION_LABEL}>
                    {CHAT_LIST_FILTERS.find((f) => f.id === listFilter)?.label}
                  </p>
                  {filteredConversations.length === 0 ? (
                    <p className="px-3 py-6 text-center text-sm text-hop-slate">
                      {search.trim()
                        ? "No chats match your search."
                        : listFilter === "archived"
                          ? "No archived chats."
                          : listFilter === "unread"
                            ? "You're all caught up."
                            : "No groups yet."}
                    </p>
                  ) : (
                    filteredConversations.map((c) => (
                      <ChatConversationRow key={c.id} conv={c} active={activeId === c.id} {...rowHandlers} />
                    ))
                  )}
                </>
              )}
              {listFilter === "all" &&
              !teamChannel &&
              !announcementChannels.length &&
              !projectChannels.length &&
              !customGroups.length &&
              !dms.length &&
              search.trim() ? (
                <p className="px-3 py-6 text-center text-sm text-hop-slate">No chats match your search.</p>
              ) : null}
            </>
          ) : null}
        </div>
      </aside>

      {/* CENTER + THREAD — full width on mobile when a chat/inbox is open */}
      <div
        className={cn(
          "min-h-0 min-w-0 flex-1",
          activeId ? "flex" : "hidden lg:flex",
        )}
      >
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-hop-white">
        {!activeId ? (
          <div className="hop-chat-wallpaper flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <MessagesSquare className="h-14 w-14 text-chat-muted/30" strokeWidth={1.25} />
            <p className="text-[15px] font-medium text-chat-fg">Select a chat</p>
            <p className="max-w-sm text-sm text-chat-muted">Pick a channel or direct message from the list to start messaging.</p>
          </div>
        ) : (
        <>
        <header className={cn(CHAT_PANEL_HEADER, "justify-between px-4")}>
          <div className="flex min-w-0 items-center gap-3">
            {detailsOpen || messageInfoOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-chat-icon hover:bg-chat-hover hover:text-chat-fg"
                onClick={() => {
                  setDetailsOpen(false);
                  closeMessageInfo();
                }}
                aria-label="Back to chat"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-chat-icon hover:bg-chat-hover hover:text-chat-fg lg:hidden"
                  onClick={() => {
                    clearActiveConversation();
                    setParams((prev) => {
                      const next = new URLSearchParams(prev);
                      next.delete("c");
                      next.delete("m");
                      next.delete("thread");
                      return next;
                    });
                  }}
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                {active ? <ChatHeaderAvatar conv={active} /> : null}
              </>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-medium leading-tight text-chat-fg">
                {detailsOpen ? "Contact info" : messageInfoOpen ? "Message info" : title}
              </h1>
              <p className="truncate text-xs leading-tight text-chat-muted">
                {detailsOpen || messageInfoOpen
                  ? messageInfoOpen && messageInfo
                    ? messageInfo.message.senderName
                    : title
                  : typingStatusLabel ?? (active?.online ? "online" : totalUnread ? `${totalUnread} unread` : "")}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {meRole === "ADMIN" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-chat-icon hover:bg-chat-hover hover:text-chat-fg"
                onClick={() => setAdminPanelOpen(true)}
                aria-label="Chat administration"
              >
                <Shield className="h-4 w-4" />
              </Button>
            ) : null}
            {active && isCustomGroup(active.slug) ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-chat-icon hover:bg-chat-hover hover:text-chat-fg"
                onClick={() => setGroupSettingsOpen(true)}
                aria-label="Group settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
            ) : null}
            {active && !detailsOpen && !messageInfoOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn("text-chat-icon hover:bg-chat-hover hover:text-chat-fg", selectionMode && "bg-hop-forest/15 text-hop-forest")}
                onClick={() => {
                  if (selectionMode) exitSelectionMode();
                  else setSelectionMode(true);
                }}
                aria-label="Toggle message selection"
              >
                <CheckSquare className="h-4 w-4" />
              </Button>
            ) : null}
            {active && !messageInfoOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn(
                  "text-chat-icon hover:bg-chat-hover hover:text-chat-fg",
                  detailsOpen && "bg-hop-forest/15 text-hop-forest",
                )}
                onClick={() => {
                  if (detailsOpen) {
                    setDetailsOpen(false);
                  } else {
                    closeMessageInfo();
                    setDetailsOpen(true);
                  }
                }}
                aria-label={detailsOpen ? "Hide details panel" : "Show details panel"}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </header>
        {detailsOpen && active && !threadRootId ? (
          <ChatInfoSidebar
            embedded
            active={active}
            meId={meId}
            meRole={meRole}
            myMemberRole={myMemberRole}
            contacts={contacts}
            messages={messages}
            galleryMedia={galleryMedia}
            canManageMembers={canManageMembers}
            canLeaveGroup={canLeaveGroup}
            detailAvailableMembers={detailAvailableMembers}
            detailsAddUserId={detailsAddUserId}
            detailsMemberBusy={detailsMemberBusy}
            panelHeaderClass={CHAT_PANEL_HEADER}
            onSetAddUserId={setDetailsAddUserId}
            onAddMember={() => void addConversationMemberFromDetails()}
            onRemoveMember={(userId) => void removeConversationMemberFromDetails(userId)}
            onLeaveGroup={() => void removeConversationMemberFromDetails(meId)}
            onPromoteMember={(userId, role) => void promoteConversationMemberFromDetails(userId, role)}
            onJumpToMessage={jumpToMessage}
            onOpenDm={(userId) => void openDm(userId)}
            onToggleMute={() => activeId && void updateConvPrefs(activeId, { muteHours: active.isMuted ? null : 24 * 365 })}
            onTogglePin={() => activeId && void updateConvPrefs(activeId, { isPinned: !active.isPinned })}
            onOpenSearch={() => {
              setDetailsOpen(false);
              setSearch("");
              messageScrollerRef.current?.focus();
              toast.info("Use the search bar in the chat list");
            }}
            onOpenGroupSettings={() => setGroupSettingsOpen(true)}
            onArchiveChat={() => activeId && void updateConvPrefs(activeId, { isArchived: true })}
            onClose={() => setDetailsOpen(false)}
            canEditGroupProfile={canEditGroupProfileActive}
            onGroupUpdated={(updated) => {
              setConversations((list) =>
                list.map((c) =>
                  c.id === updated.id
                    ? {
                        ...c,
                        name: updated.name,
                        description: updated.description,
                        iconUrl: updated.iconUrl,
                      }
                    : c,
                ),
              );
            }}
          />
        ) : messageInfoOpen ? (
          <ChatMessageInfoPanel loading={messageInfoLoading} info={messageInfo} />
        ) : (
        <>
        <div
          className="hop-chat-wallpaper relative flex min-h-0 flex-1 flex-col overflow-hidden"
          onDragOver={(e) => {
            if (!activeId) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files);
          }}
        >
          {dragOver ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-chat-shell/80">
              <p className="rounded-xl border border-dashed border-hop-forest/50 bg-chat-panel px-6 py-4 text-sm font-medium text-chat-fg">
                Drop files to send
              </p>
            </div>
          ) : null}
          <div
            ref={messageScrollerRef}
            className="hop-scrollbar-premium flex h-full min-h-0 w-full flex-col-reverse gap-3 overflow-y-auto px-2 py-3 pt-4 sm:px-3 sm:py-4"
          >
          <AnimatePresence initial={false}>
            {messagesForRender.map((msg, index) => {
              const mine = msg.senderId === meId;
              const isSystem = msg.messageType === "SYSTEM";
              const meta = msg.metadata ?? {};
              const deletedForEveryone = Boolean((meta as Record<string, unknown>).deletedForEveryone);
              const selected = selectedMessageIds.includes(msg.id);
              const canEdit = mine && !deletedForEveryone && isWithinEditWindow(msg.createdAt);
              const currentDate = new Date(msg.createdAt);
              const olderMsg =
                index < messagesForRender.length - 1 ? messagesForRender[index + 1] : null;
              const showDateSeparator =
                !olderMsg ||
                currentDate.toDateString() !== new Date(olderMsg.createdAt).toDateString();
              const isGroupedWithPrevious =
                Boolean(olderMsg) &&
                !showDateSeparator &&
                olderMsg.senderId === msg.senderId &&
                olderMsg.messageType !== "SYSTEM";
              const showAvatar = !mine && !isGroupedWithPrevious;
              const showSenderLabel =
                !mine &&
                !isGroupedWithPrevious &&
                active?.type === "CHANNEL" &&
                msg.messageType !== "STICKER";
              const dayLabel = (() => {
                const today = new Date();
                const yesterday = new Date();
                yesterday.setDate(today.getDate() - 1);
                if (currentDate.toDateString() === today.toDateString()) return "Today";
                if (currentDate.toDateString() === yesterday.toDateString()) return "Yesterday";
                return currentDate.toLocaleDateString([], { month: "short", day: "numeric" });
              })();
              if (isSystem) {
                return (
                  <motion.div
                    key={msg.id}
                    id={`chat-msg-${msg.id}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="my-2 flex justify-center scroll-mt-24 px-6"
                  >
                    <span className="max-w-[90%] rounded-lg border border-hop-ink/10 bg-hop-white px-3 py-1.5 text-center text-[12px] leading-relaxed text-hop-slate shadow-sm">
                      {msg.body.replace(/\*\*/g, "")}
                    </span>
                  </motion.div>
                );
              }
              return (
                <div key={msg.id}>
                {showDateSeparator ? (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full border border-hop-ink/10 bg-hop-white px-3 py-1 text-xs font-medium text-hop-slate shadow-sm">
                      {dayLabel}
                    </span>
                  </div>
                ) : null}
                <motion.div
                  key={msg.id}
                  id={`chat-msg-${msg.id}`}
                  initial={false}
                  animate={{ opacity: 1 }}
                  className={cn(
                    "flex scroll-mt-24",
                    mine ? "justify-end" : "justify-start",
                    !isGroupedWithPrevious && "mt-2",
                  )}
                  onClick={() => {
                    if (!selectionMode) return;
                    toggleMessageSelection(msg.id);
                  }}
                >
                  <ChatMessageRow
                    msg={msg}
                    mine={mine}
                    meId={meId}
                    meRole={meRole}
                    selected={selected}
                    selectionMode={selectionMode}
                    canEdit={canEdit}
                    deletedForEveryone={deletedForEveryone}
                    showAvatar={showAvatar}
                    showSenderLabel={showSenderLabel}
                    highlightMessageId={highlightMessageId}
                    isInbox={false}
                    isGroupChat={isGroupChat}
                    reactionPickerOpen={reactionPickerMsgId === msg.id}
                    avatarUrl={(path) => apiUrl(`/api/profile/avatar/${path}`)}
                    renderText={(text) => renderMessageWithMentions(text, { onDark: mine })}
                    getTickState={getMessageTickState}
                    onToggleReaction={(id, emoji) => void toggleReaction(id, emoji)}
                    onReactionPickerOpenChange={(open) => setReactionPickerMsgId(open ? msg.id : null)}
                    onReply={() => {
                      setEditingId(null);
                      setReplyTo({ id: msg.id, body: msg.body, senderFullName: msg.sender.fullName });
                    }}
                    onJumpToQuotedMessage={jumpToQuotedMessage}
                    onForward={() => setForwardMsg(msg)}
                    onCopy={() => void copyMessage(msg.body)}
                    onDelete={() =>
                      setDeleteDialog({
                        ids: [msg.id],
                        canDeleteForEveryone: canDeleteForEveryone(msg),
                      })
                    }
                    onEdit={() => {
                      setEditingId(msg.id);
                      setReplyTo(null);
                      setDraft(msg.body);
                      requestAnimationFrame(() => draftRef.current?.focus());
                    }}
                    onPin={() => void toggleMessagePinned(msg)}
                    onStar={() => void toggleStar(msg)}
                    onInfo={() => void openMessageInfo(msg.id)}
                    onSeenBy={() => void openSeenBy(msg.id)}
                    onCreateTask={() => setCreateTaskFrom({ id: msg.id, body: msg.body })}
                    onSelect={() => toggleMessageSelection(msg.id)}
                    onOpenThread={() => void openThread(msg.id)}
                    onOpenTask={(id) => navigate(`/tasks/${id}`)}
                    onOpenProject={(id) => navigate(`/projects/${id}`)}
                    onPollUpdated={() => activeId && void loadMessages(activeId)}
                    initials={initials}
                  />
                </motion.div>
                </div>
              );
            })}
          </AnimatePresence>
          </div>
          <AnimatePresence>
            {showScrollToBottom ? (
              <motion.button
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                type="button"
                onClick={() => scrollToBottom("smooth")}
                className="absolute bottom-3 right-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-hop-ink/10 bg-hop-white text-hop-ink shadow-md"
                aria-label="Scroll to latest messages"
              >
                <ChevronDown className="h-4 w-4" />
              </motion.button>
            ) : null}
          </AnimatePresence>
        </div>
        {selectionMode ? (
          <div className="flex shrink-0 items-center gap-3 border-t border-hop-ink/10 bg-hop-white px-4 py-2.5">
            <button
              type="button"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-hop-slate transition hover:bg-hop-paper hover:text-hop-ink"
              onClick={exitSelectionMode}
              aria-label="Cancel selection"
            >
              <X className="h-5 w-5" />
            </button>
            <p className="min-w-0 flex-1 text-sm font-medium text-hop-ink">
              {selectedMessageIds.length} selected
            </p>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 rounded-full text-hop-forest hover:bg-hop-mint/25 hover:text-hop-forest disabled:opacity-40"
                disabled={selectedMessageIds.length === 0}
                onClick={() => setBulkForwardOpen(true)}
                aria-label="Forward selected messages"
              >
                <Send className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 rounded-full text-rose-700 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-40"
                disabled={selectedMessageIds.length === 0}
                onClick={() =>
                  setDeleteDialog({
                    ids: selectedMessageIds,
                    canDeleteForEveryone: canDeleteSelectionForEveryone(selectedMessageIds),
                  })
                }
                aria-label="Delete selected messages"
              >
                <Trash2 className="h-5 w-5" />
              </Button>
            </div>
          </div>
        ) : !canPostActive ? (
          <div className="border-t border-chat-border bg-chat-panel px-4 py-3 text-center text-xs text-chat-muted">
            {active?.postPolicy === "ANNOUNCEMENTS"
              ? "Only admins can post here. You can read messages and react."
              : "Only channel admins can post in this chat."}
          </div>
        ) : (
        <form
          onSubmit={onSend}
          className="flex shrink-0 flex-col gap-2 border-t border-hop-ink/10 bg-hop-white px-3 py-2.5 sm:px-4"
        >
          {uploadProgress ? (
            <div className="rounded-xl border border-chat-border bg-chat-shell px-3 py-2">
              <div className="mb-1 flex justify-between text-xs text-chat-muted">
                <span className="truncate">Uploading {uploadProgress.name}</span>
                <span>{uploadProgress.progress}%</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-chat-hover">
                <div
                  className="h-full rounded-full bg-hop-forest transition-all duration-200"
                  style={{ width: `${uploadProgress.progress}%` }}
                />
              </div>
            </div>
          ) : null}
          {/* items-end: bottom-align with growing textarea (WhatsApp-style). All controls h-10 so baselines match. */}
          <div className="flex items-end gap-2">
            <div className="flex shrink-0 items-end gap-1">
              <ChatComposeExtras
                conversationId={activeId}
                threadRootId={threadRootId}
                disabled={!canPostActive || Boolean(uploadProgress) || sending}
                onSent={() => activeId && void loadMessages(activeId)}
              />
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                multiple
                accept="image/*,image/gif,video/*,audio/*,.pdf,.zip,.doc,.docx,.xls,.xlsx"
                onChange={(e) => {
                  if (e.target.files?.length) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="ghost"
                className="size-10 shrink-0 rounded-lg text-chat-muted hover:bg-chat-hover hover:text-chat-fg"
                onClick={() => fileRef.current?.click()}
                aria-label="Attach file"
                title="Attach file"
                disabled={!activeId || !canPostActive || Boolean(uploadProgress)}
              >
                <Paperclip className="h-5 w-5" />
              </Button>
              <ChatVoiceRecorder
                disabled={!activeId || !canPostActive || Boolean(uploadProgress) || sending}
                onRecorded={(file) => void uploadFiles([file])}
                onError={(m) => toast.error(m)}
              />
            </div>
            <div className="relative min-w-0 flex-1">
            {mentionPickerOpen ? (
              <div className="absolute bottom-full left-0 z-20 mb-2 w-full max-w-sm overflow-hidden rounded-xl border border-chat-border bg-chat-elevated shadow-lg">
                <p className="border-b border-chat-border px-3 py-1.5 text-xs font-medium text-chat-muted">
                  Mention someone · ↑↓ navigate · Enter select
                </p>
                <ul className="max-h-48 overflow-y-auto py-1">
                  {mentionSuggestions.map((user, index) => (
                    <li key={user.id}>
                      <button
                        ref={(el) => {
                          mentionItemRefs.current[index] = el;
                        }}
                        type="button"
                        className={cn(
                          "flex w-full items-center gap-2 px-3 py-2 text-left transition-colors",
                          index === mentionIndex ? "bg-chat-hover" : "hover:bg-chat-hover/60",
                        )}
                        onMouseEnter={() => setMentionIndex(index)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectMention(user);
                        }}
                      >
                        <Avatar size="sm">
                          {user.avatarPath ? (
                            <AvatarImage src={apiUrl(`/api/profile/avatar/${user.avatarPath}`)} alt={user.fullName} />
                          ) : null}
                          <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">{initials(user.fullName)}</AvatarFallback>
                        </Avatar>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-chat-fg">{user.fullName}</span>
                          <span className="text-xs text-hop-forest">@{primaryMentionHandle(user)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {replyTo ? (
              <div className="mb-2 rounded-xl border border-chat-border bg-chat-shell p-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-hop-forest">
                      {threadRootId ? "Replying in thread" : "Replying in channel"} · {replyTo.senderFullName}
                    </p>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-chat-fg">
                      {renderMessageWithMentions(replyTo.body)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="h-7 w-7 shrink-0 text-chat-icon hover:bg-chat-hover hover:text-chat-fg"
                    onClick={() => setReplyTo(null)}
                    aria-label="Cancel reply"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}
            {editingId ? (
              <div className="mb-2 rounded-xl border border-chat-border bg-chat-shell p-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-hop-forest">Editing message</p>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-chat-fg">{draft ? renderMessageWithMentions(draft) : ""}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="h-7 w-7 shrink-0 text-chat-icon hover:bg-chat-hover hover:text-chat-fg"
                    onClick={() => {
                      setEditingId(null);
                      setDraft("");
                    }}
                    aria-label="Cancel edit"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}
            <Textarea
              ref={draftRef}
              value={draft}
              rows={1}
              onChange={(e) => {
                const value = e.target.value;
                setDraft(value);
                syncMentionAnchor(value, e.target.selectionStart);
                if (activeId && value.trim()) scheduleTypingPulse(activeId);
                else if (activeId) stopTyping(activeId);
              }}
              onBlur={() => {
                if (activeId) stopTyping(activeId);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  closeMentionPicker();
                  return;
                }
                if (mentionPickerOpen) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionSuggestions.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length);
                    return;
                  }
                  if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
                    e.preventDefault();
                    const picked = mentionSuggestions[mentionIndex];
                    if (picked) selectMention(picked);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              onClick={(e) => syncMentionAnchor(draft, e.currentTarget.selectionStart)}
              onKeyUp={(e) => syncMentionAnchor(draft, e.currentTarget.selectionStart)}
              placeholder={
                activeId
                  ? threadRootId
                    ? "Reply in thread…"
                    : "Message…"
                  : "Select a conversation"
              }
              disabled={!activeId || !canPostActive}
              className="block !min-h-10 max-h-32 resize-none rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-2 text-[15px] leading-snug text-hop-ink placeholder:text-hop-slate focus-visible:ring-1 focus-visible:ring-hop-forest/40"
            />
          </div>
          <Button
            type="submit"
            disabled={sending || !draft.trim() || !activeId || !canPostActive || Boolean(uploadProgress)}
            aria-label="Send message"
            className="size-10 shrink-0 self-end rounded-full bg-hop-forest p-0 text-white hover:bg-hop-forest/90 disabled:bg-hop-forest/35 disabled:opacity-100"
          >
            <Send className="h-4 w-4" />
          </Button>
          </div>
        </form>
        )}
        </>
        )}
        </>
        )}
      </main>
      {threadRootId && activeId ? (
        <ChatThreadPanel
          open
          messages={threadMessages}
          meId={meId}
          showSenderNames={active?.type === "CHANNEL"}
          onClose={closeThread}
          getTick={getMessageTickState}
          onJumpToQuotedMessage={jumpToQuotedMessage}
          onReplyQuote={(r) => {
            setEditingId(null);
            setReplyTo(r);
            draftRef.current?.focus();
          }}
          onCopy={(t) => void copyMessage(t)}
          onForward={(m) => setForwardMsg(m)}
          onStar={(m) => void toggleStar(m)}
          onEdit={(m) => {
            setEditingId(m.id);
            setReplyTo(null);
            setDraft(m.body);
            requestAnimationFrame(() => draftRef.current?.focus());
          }}
          onPin={(m) => void toggleMessagePinned(m)}
          onDelete={(id) => {
            const msg = threadMessages.find((m) => m.id === id) ?? messages.find((m) => m.id === id);
            if (!msg) return;
            setDeleteDialog({ ids: [id], canDeleteForEveryone: canDeleteForEveryone(msg) });
          }}
          onToggleReaction={(id, emoji) => void toggleReaction(id, emoji)}
          endRef={threadScrollRef}
          highlightMessageId={highlightMessageId}
          onOpenTask={(id) => navigate(`/tasks/${id}`)}
          onOpenProject={(id) => navigate(`/projects/${id}`)}
          onPollUpdated={() => activeId && threadRootId && void loadThreadMessages(activeId, threadRootId)}
          onCreateTaskFromMessage={(m) => setCreateTaskFrom({ id: m.id, body: m.body })}
          allowCreateTask
        />
      ) : null}
      </div>
    </div>
    </div>
    </>
  );
}

