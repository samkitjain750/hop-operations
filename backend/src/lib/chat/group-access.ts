import { db } from "@/lib/db.js";

export type ChatMemberRole = "MEMBER" | "ADMIN" | "OWNER";

export const GROUP_NAME_MAX_LENGTH = 20;

export function isTeamChannel(slug: string | null) {
  return slug === "team";
}

export function isProjectChannelSlug(slug: string | null | undefined) {
  return Boolean(slug?.startsWith("project:"));
}

export function isAnnouncementChannelSlug(slug: string | null | undefined) {
  return Boolean(slug?.startsWith("announcement:"));
}

export type ChatPostPolicy = "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";

export async function getChatMemberRole(conversationId: string, userId: string): Promise<ChatMemberRole | null> {
  const role = await db.conversation.getMemberRole(conversationId, userId);
  return role;
}

export async function canManageGroup(conversationId: string, userId: string, platformRole: string) {
  if (platformRole === "ADMIN") return true;
  const conv = await db.conversation.findById(conversationId);
  if (!conv || conv.type !== "CHANNEL") return false;
  if (isProjectChannelSlug(conv.slug) || conv.projectId) return false;
  const role = await getChatMemberRole(conversationId, userId);
  return role === "ADMIN" || role === "OWNER";
}

/** Any member of Team or custom groups may edit name and icon. */
export async function canEditGroupProfile(conversationId: string, userId: string) {
  if (!(await db.conversation.isMember(conversationId, userId))) return false;
  const conv = await db.conversation.findById(conversationId);
  if (!conv || conv.type !== "CHANNEL") return false;
  if (isProjectChannelSlug(conv.slug) || conv.projectId) return false;
  if (isAnnouncementChannelSlug(conv.slug) || conv.postPolicy === "ANNOUNCEMENTS") return false;
  return isTeamChannel(conv.slug) || Boolean(conv.slug?.startsWith("group:"));
}

export async function canPostInGroup(conversationId: string, userId: string, platformRole = "EMPLOYEE") {
  if (!(await db.conversation.isMember(conversationId, userId))) return false;
  const conv = await db.conversation.findById(conversationId);
  if (!conv) return false;
  if (conv.type === "INBOX") return false;
  if (conv.type === "DM") return true;
  const policy = conv.postPolicy ?? "OPEN";
  if (policy === "OPEN") return true;
  if (platformRole === "ADMIN") return true;
  const role = await getChatMemberRole(conversationId, userId);
  return role === "ADMIN" || role === "OWNER";
}
