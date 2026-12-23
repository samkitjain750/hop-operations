import { isAnnouncementChannel, isCustomGroup, isProjectChannel, isTeamChannel } from "@/lib/chat/groups";
import { formatTime } from "@/lib/datetime";

export type ConversationListItem = {
  id: string;
  type: "CHANNEL" | "DM" | "INBOX";
  name: string;
  slug: string | null;
  projectId?: string | null;
  postPolicy?: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
  unreadCount: number;
  lastMessagePreview: string | null;
  lastMessageAt?: string | Date | null;
  isPinned?: boolean;
  isArchived?: boolean;
  isMuted?: boolean;
  peer?: { userId: string; user: { fullName: string; email?: string; avatarPath?: string | null } } | null;
  online?: boolean;
};

export function conversationLabel(conv: ConversationListItem) {
  if (conv.type === "DM") return conv.peer?.user.fullName ?? conv.name;
  return conv.name;
}

export function matchesConversationSearch(conv: ConversationListItem, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const label = conversationLabel(conv).toLowerCase();
  const preview = (conv.lastMessagePreview ?? "").toLowerCase();
  const email = conv.peer?.user.email?.toLowerCase() ?? "";
  return label.includes(q) || preview.includes(q) || email.includes(q);
}

export function formatConversationTime(value: string | Date | null | undefined) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) return formatTime(d);
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function sortConversations<T extends ConversationListItem>(list: T[]) {
  return [...list].sort((a, b) => {
    const pin = Number(b.isPinned) - Number(a.isPinned);
    if (pin !== 0) return pin;
    const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return bt - at;
  });
}

export function partitionChats(conversations: ConversationListItem[]) {
  const channels = conversations.filter((c) => c.type === "CHANNEL");
  const teamChannel = channels.find((c) => isTeamChannel(c.slug));
  const announcementChannels = channels.filter((c) => isAnnouncementChannel(c.slug, c.postPolicy));
  const projectChannels = channels.filter(
    (c) => (isProjectChannel(c.slug) || c.projectId) && !isAnnouncementChannel(c.slug, c.postPolicy),
  );
  const customGroups = channels.filter((c) => isCustomGroup(c.slug));
  const dms = conversations.filter((c) => c.type === "DM");
  const inbox = conversations.find((c) => c.type === "INBOX");
  return { teamChannel, announcementChannels, projectChannels, customGroups, dms, inbox };
}
