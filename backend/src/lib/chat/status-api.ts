import { getAvatarUrl } from "@/lib/avatar.js";
import { isUserOnline } from "@/lib/socket.js";
import type { ChatStatusRow } from "@/lib/db/chatStatuses.js";

export function statusMediaUrl(mediaPath: string | null) {
  if (!mediaPath) return null;
  return `/uploads/chat/${mediaPath}`;
}

export function serializeStatus(s: ChatStatusRow, viewerId: string) {
  return {
    id: s.id,
    userId: s.userId,
    type: s.type,
    body: s.body,
    bgColor: s.bgColor,
    mediaUrl: statusMediaUrl(s.mediaPath),
    createdAt: s.createdAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    viewedByMe: Boolean(s.viewedByMe),
    viewCount: s.viewCount ?? 0,
    isOwner: s.userId === viewerId,
    reactions: s.reactions ?? [],
    user: s.fullName
      ? {
          id: s.userId,
          fullName: s.fullName,
          avatarUrl: getAvatarUrl(s.avatarPath),
        }
      : undefined,
  };
}

export function serializeRing(
  r: { userId: string; fullName: string; avatarPath: string | null; itemCount: number; hasUnviewed: boolean },
  viewerId: string,
) {
  return {
    userId: r.userId,
    fullName: r.fullName,
    avatarUrl: getAvatarUrl(r.avatarPath),
    itemCount: r.itemCount,
    hasUnviewed: r.hasUnviewed,
    isMe: r.userId === viewerId,
    online: isUserOnline(r.userId),
  };
}
