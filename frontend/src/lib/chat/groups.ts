export type ChatMemberRole = "MEMBER" | "ADMIN" | "OWNER";

export const GROUP_NAME_MAX_LENGTH = 20;

export function isTeamChannel(slug: string | null | undefined) {
  return slug === "team";
}

export function isProjectChannel(slug: string | null | undefined) {
  return Boolean(slug?.startsWith("project:"));
}

export function isAnnouncementChannel(
  slug: string | null | undefined,
  postPolicy?: string | null,
) {
  return Boolean(slug?.startsWith("announcement:")) || postPolicy === "ANNOUNCEMENTS";
}

export function isCustomGroup(slug: string | null | undefined) {
  return Boolean(slug?.startsWith("group:"));
}

export function canPostInChat(
  conv: { type: string; slug?: string | null; postPolicy?: string | null },
  platformRole: string,
  memberRole: ChatMemberRole | null | undefined,
) {
  if (conv.type === "INBOX") return false;
  if (conv.type === "DM") return true;
  const policy = conv.postPolicy ?? "OPEN";
  if (policy === "OPEN") return true;
  if (platformRole === "ADMIN") return true;
  return memberRole === "ADMIN" || memberRole === "OWNER";
}

export function canManageChatGroup(
  slug: string | null | undefined,
  platformRole: string,
  memberRole: ChatMemberRole | null | undefined,
) {
  if (platformRole === "ADMIN") return true;
  if (isProjectChannel(slug)) return false;
  if (isTeamChannel(slug) || isCustomGroup(slug)) {
    return memberRole === "ADMIN" || memberRole === "OWNER";
  }
  return false;
}

/** Team + custom groups — not project or announcement channels (managed elsewhere). */
export function canLeaveChatGroup(
  slug: string | null | undefined,
  projectId?: string | null,
  postPolicy?: string | null,
) {
  if (isProjectChannel(slug) || projectId) return false;
  if (isAnnouncementChannel(slug, postPolicy)) return false;
  return isTeamChannel(slug) || isCustomGroup(slug);
}

export function isMemberManagedChannel(
  slug: string | null | undefined,
  projectId?: string | null,
  postPolicy?: string | null,
) {
  if (isProjectChannel(slug) || projectId) return false;
  if (isAnnouncementChannel(slug, postPolicy)) return false;
  return isTeamChannel(slug) || isCustomGroup(slug);
}

/** Any member may edit group name and icon (Team + custom groups). */
export function canEditGroupProfile(
  slug: string | null | undefined,
  projectId?: string | null,
  postPolicy?: string | null,
) {
  if (isProjectChannel(slug) || projectId) return false;
  if (isAnnouncementChannel(slug, postPolicy)) return false;
  return isTeamChannel(slug) || isCustomGroup(slug);
}
