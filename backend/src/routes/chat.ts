import path from "node:path";
import fs from "node:fs";
import { Router } from "express";
import multer from "multer";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth, requireRole } from "@/lib/guards.js";
import { createId } from "@/lib/db/connection.js";
import { parseMentionUserIds } from "@/lib/chat/mentions.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { emitToConversation, emitStatusUpdate, emitToUser, isUserOnline } from "@/lib/socket.js";
import { serializeRing, serializeStatus } from "@/lib/chat/status-api.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { emitReceiptUpdates, markConversationRead } from "@/lib/chat/receipts.js";
import { canEditGroupProfile, canManageGroup, canPostInGroup, GROUP_NAME_MAX_LENGTH, isProjectChannelSlug, isTeamChannel } from "@/lib/chat/group-access.js";
import { emitGroupMembershipEvent } from "@/lib/chat/group-events.js";
import { logChatModeration } from "@/lib/chat/moderation.js";
import { buildPollOptions, normalizePollVote } from "@/lib/chat/rich-messages.js";
import { searchChat } from "@/lib/chat/search.js";
import {
  countInboxUnread,
  getInboxForUser,
  sortInboxMessages,
  syncInboxFromNotifications,
} from "@/lib/chat/inbox.js";
import { taskCollaborators } from "@/lib/db/taskCollaborators.js";
import { getProjectAccessInfo, canViewProject } from "@/lib/projects/access.js";
import { canAccessTask, getTaskForAccess } from "@/lib/tasks/access.js";
import { isDriveEnabled, getDriveChatFolderId, isDriveUploadReady, DriveSetupError } from "@/lib/drive/config.js";
import { getEffectiveDriveRootFolderId } from "@/lib/drive/folders.js";
import { storeFileOnDrive } from "@/lib/drive/upload.js";
import { readFile, unlink } from "node:fs/promises";
import { uploadDirs } from "@/lib/paths.js";

function withChatMediaUrls<T extends { iconPath?: string | null; bannerPath?: string | null }>(c: T) {
  return {
    ...c,
    iconUrl: c.iconPath ? `/uploads/chat/${c.iconPath}` : null,
    bannerUrl: c.bannerPath ? `/uploads/chat/${c.bannerPath}` : null,
  };
}

async function enrichConversation(
  c: Awaited<ReturnType<typeof db.conversation.listForUser>>[number],
  viewerId: string,
) {
  const members = await db.conversation.getMembers(c.id);
  const dmPeer = c.type === "DM" ? members.find((m) => m.userId !== viewerId) : null;
  return {
    ...withChatMediaUrls(c),
    members,
    peer: dmPeer ? { userId: dmPeer.userId, user: dmPeer.user } : null,
    online: dmPeer ? isUserOnline(dmPeer.userId) : undefined,
  };
}

async function validatedThreadRootId(
  conversationId: string,
  raw: unknown,
): Promise<{ ok: true; threadRootId: string | null } | { ok: false; message: string }> {
  if (raw == null || raw === "") return { ok: true, threadRootId: null };
  const threadRootId = String(raw).trim();
  if (!threadRootId) return { ok: true, threadRootId: null };
  const anchor = await db.chatMessage.findById(threadRootId);
  if (!anchor?.conversationId || anchor.conversationId !== conversationId) return { ok: false, message: "Invalid thread" };
  if (anchor.deletedAt) return { ok: false, message: "Invalid thread" };
  if (anchor.threadRootId) return { ok: false, message: "Invalid thread root" };
  return { ok: true, threadRootId };
}

async function notifyChatMentions(conversationId: string, senderId: string, body: string, senderName: string) {
  const members = await db.conversation.getMembers(conversationId);
  const mentionable = members.map((m) => ({
    id: m.userId,
    fullName: m.user.fullName,
    email: m.user.email,
  }));
  const mentionedUserIds = parseMentionUserIds(body, mentionable).filter((id) => id !== senderId);
  if (!mentionedUserIds.length) return;
  await notifyUsers(mentionedUserIds, {
    title: `${senderName} mentioned you in chat`,
    message: body.slice(0, 160),
    type: "INFO",
    url: `/chat?c=${conversationId}`,
    category: "chat",
  });
}

export const chatRouter = Router();
const uploadDir = uploadDirs.chat;
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, uploadDir),
    filename: (_r, file, cb) => cb(null, `${createId()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80)}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const groupUploadDir = path.join(uploadDir, "groups");
fs.mkdirSync(groupUploadDir, { recursive: true });
const groupUpload = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, groupUploadDir),
    filename: (_r, file, cb) => cb(null, `${createId()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80)}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_r, file, cb) => {
    if (!file.mimetype.startsWith("image/")) cb(new Error("Only images allowed"));
    else cb(null, true);
  },
});

function deleteGroupIconFile(iconPath: string | null | undefined) {
  if (!iconPath?.startsWith("groups/")) return;
  const fullPath = path.join(uploadDir, iconPath);
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    /* ignore missing file */
  }
}

chatRouter.get("/search", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) {
    return ok(res, { messages: [], media: [], people: [], channels: [] });
  }
  const results = await searchChat(auth.session.sub, q);
  return ok(res, results);
});

chatRouter.get("/contacts", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const users = (await db.user.findMany({
    select: { id: true, fullName: true, email: true, role: true, isActive: true, avatarPath: true },
    orderBy: { createdAt: "desc" },
  })).filter((u) => u.isActive && u.id !== auth.session.sub);
  return ok(res, users.map((u) => ({ ...u, online: isUserOnline(u.id) })));
});

function countListUnread(
  list: Array<{ type?: string; unreadCount: number; isArchived?: boolean; isMuted?: boolean }>,
  opts?: { excludeInbox?: boolean },
) {
  return list
    .filter((c) => !c.isArchived && !c.isMuted && !(opts?.excludeInbox && c.type === "INBOX"))
    .reduce((s, c) => s + c.unreadCount, 0);
}

async function resolveInboxUnread(userId: string) {
  return countInboxUnread(userId);
}

chatRouter.get("/conversations", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  await db.conversation.ensureTeam();
  await db.conversation.syncAnnouncementMembers();
  await db.conversation.ensureInbox(auth.session.sub);
  const visibleProjectIds = await db.project.listVisibleProjectIds(auth.session.sub, auth.session.role);
  await Promise.all(visibleProjectIds.map((projectId) => db.conversation.ensureProjectChannel(projectId)));
  const archived = req.query.archived === "1" || req.query.archived === "true";
  const q = typeof req.query.q === "string" ? req.query.q : undefined;
  const list = await db.conversation.listForUser(auth.session.sub, { archived, q });
  const enriched = await Promise.all(list.map((c) => enrichConversation(c, auth.session.sub)));
  const inboxUnread = await resolveInboxUnread(auth.session.sub);
  let chatsUnread: number;
  if (archived) {
    const active = await db.conversation.listForUser(auth.session.sub, { archived: false });
    const activeEnriched = await Promise.all(active.map((c) => enrichConversation(c, auth.session.sub)));
    chatsUnread = countListUnread(activeEnriched, { excludeInbox: true });
  } else {
    chatsUnread = countListUnread(enriched, { excludeInbox: true });
  }
  const totalUnread = chatsUnread + inboxUnread;
  return ok(res, { conversations: enriched, totalUnread, chatsUnread, inboxUnread });
});

chatRouter.patch("/conversations/:id/preferences", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = req.params.id;
  if (!(await db.conversation.isMember(conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const data: { isPinned?: boolean; isArchived?: boolean; mutedUntil?: Date | null } = {};
  if (req.body?.isPinned !== undefined) data.isPinned = Boolean(req.body.isPinned);
  if (req.body?.isArchived !== undefined) data.isArchived = Boolean(req.body.isArchived);
  if (req.body?.mutedUntil === null) data.mutedUntil = null;
  else if (req.body?.mutedUntil != null) {
    const d = new Date(String(req.body.mutedUntil));
    if (Number.isNaN(d.getTime())) return fail(res, "Invalid mutedUntil");
    data.mutedUntil = d;
  } else if (req.body?.muteHours != null) {
    const hours = Number(req.body.muteHours);
    if (hours <= 0) data.mutedUntil = new Date("2099-12-31T23:59:59.000Z");
    else data.mutedUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
  }
  if (!Object.keys(data).length) return fail(res, "No preferences to update");
  await db.conversation.updateMemberPrefs(conversationId, auth.session.sub, data);
  let match =
    (await db.conversation.listForUser(auth.session.sub, { archived: false })).find((c) => c.id === conversationId) ??
    null;
  if (!match) {
    match =
      (await db.conversation.listForUser(auth.session.sub, { archived: true })).find((c) => c.id === conversationId) ??
      null;
  }
  const enriched = match ? await enrichConversation(match, auth.session.sub) : null;
  const active = await db.conversation.listForUser(auth.session.sub, { archived: false });
  const activeEnriched = await Promise.all(active.map((c) => enrichConversation(c, auth.session.sub)));
  return ok(res, {
    conversation: enriched,
    totalUnread: countListUnread(activeEnriched),
  });
});

chatRouter.get("/inbox-summary", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const inbox = await getInboxForUser(auth.session.sub, 1);
  const list = await db.conversation.listForUser(auth.session.sub, { archived: false });
  const chatsUnread = countListUnread(list, { excludeInbox: true });
  return ok(res, {
    inboxUnread: inbox.unreadCount,
    chatsUnread,
    totalUnread: chatsUnread + inbox.unreadCount,
  });
});

chatRouter.get("/inbox", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 80));
  const inbox = await getInboxForUser(auth.session.sub, limit);
  return ok(res, inbox);
});

chatRouter.post("/inbox/read", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const inbox = await db.conversation.ensureInbox(auth.session.sub);
  await markConversationRead(inbox.id, auth.session.sub);
  emitToConversation(inbox.id, "chat:read", {
    conversationId: inbox.id,
    userId: auth.session.sub,
    lastReadAt: new Date().toISOString(),
  });
  const list = await db.conversation.listForUser(auth.session.sub, { archived: false });
  const chatsUnread = countListUnread(list, { excludeInbox: true });
  return ok(res, {
    read: true,
    inboxUnread: 0,
    chatsUnread,
    totalUnread: chatsUnread,
  });
});

chatRouter.patch("/inbox/messages/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const inbox = await db.conversation.ensureInbox(auth.session.sub);
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg || msg.conversationId !== inbox.id) return fail(res, "Not found", 404);
  const dismissed = req.body?.dismissed === true;
  const read = req.body?.read === true;
  const patch: Record<string, unknown> = {};
  if (dismissed) patch.inboxDismissed = true;
  if (read) patch.inboxRead = true;
  const updated = await db.chatMessage.mergeMetadata(msg.id, patch);
  const payload = await getInboxForUser(auth.session.sub, 80);
  const list = await db.conversation.listForUser(auth.session.sub, { archived: false });
  const chatsUnread = countListUnread(list, { excludeInbox: true });
  return ok(res, {
    message: updated,
    inboxUnread: payload.unreadCount,
    chatsUnread,
    totalUnread: chatsUnread + payload.unreadCount,
  });
});

chatRouter.post("/inbox/clear-read", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const inbox = await db.conversation.ensureInbox(auth.session.sub);
  const member = await db.conversation.getMembers(inbox.id);
  const me = member.find((m) => m.userId === auth.session.sub);
  const lastReadAt = me?.lastReadAt ? new Date(me.lastReadAt) : null;
  const messages = await db.chatMessage.findByConversation(inbox.id, auth.session.sub, 200);
  for (const m of messages) {
    const created = new Date(m.createdAt);
    const meta = (m.metadata ?? {}) as Record<string, unknown>;
    if (meta.inboxDismissed === true) continue;
    if (lastReadAt && created.getTime() <= lastReadAt.getTime()) {
      await db.chatMessage.mergeMetadata(m.id, { inboxDismissed: true });
    }
  }
  const payload = await getInboxForUser(auth.session.sub, 80);
  const list = await db.conversation.listForUser(auth.session.sub, { archived: false });
  const chatsUnread = countListUnread(list, { excludeInbox: true });
  return ok(res, {
    cleared: true,
    inboxUnread: payload.unreadCount,
    chatsUnread,
    totalUnread: chatsUnread + payload.unreadCount,
  });
});

chatRouter.post("/conversations/dm", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const peerId = String(req.body?.userId ?? "").trim();
  if (!peerId || peerId === auth.session.sub) return fail(res, "Invalid userId");
  const peer = await db.user.findUnique({ where: { id: peerId }, select: { isActive: true } });
  if (!peer?.isActive) return fail(res, "User not found", 404);
  const conversation = await db.conversation.findOrCreateDm(auth.session.sub, peerId);
  const members = await db.conversation.getMembers(conversation.id);
  return ok(res, { ...withChatMediaUrls(conversation), members, online: isUserOnline(peerId) });
});

chatRouter.get("/conversations/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || !(await db.conversation.isMember(conv.id, auth.session.sub))) return fail(res, "Not found", 404);
  const members = await db.conversation.getMembers(conv.id);
  const dmPeer = conv.type === "DM" ? members.find((m) => m.userId !== auth.session.sub) : null;
  return ok(res, {
    ...withChatMediaUrls(conv),
    members,
    peer: dmPeer ? { userId: dmPeer.userId, user: dmPeer.user } : null,
    online: dmPeer ? isUserOnline(dmPeer.userId) : undefined,
  });
});

chatRouter.post("/conversations/groups", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > GROUP_NAME_MAX_LENGTH) {
    return fail(res, `Group name required (max ${GROUP_NAME_MAX_LENGTH} chars)`);
  }
  const description =
    req.body?.description != null && String(req.body.description).trim()
      ? String(req.body.description).trim().slice(0, 500)
      : null;
  const rawIds = Array.isArray(req.body?.memberIds) ? (req.body.memberIds as unknown[]) : [];
  const memberIds = [
    ...new Set(rawIds.map((id) => String(id).trim()).filter((id) => id.length > 0)),
  ].filter((id) => id !== auth.session.sub);
  for (const uid of memberIds) {
    const u = await db.user.findUnique({ where: { id: uid }, select: { isActive: true } });
    if (!u?.isActive) return fail(res, `User not found: ${uid}`, 404);
  }
  const group = await db.conversation.createGroup({
    name,
    description,
    createdById: auth.session.sub,
    memberIds,
  });
  await emitGroupMembershipEvent({
    conversationId: group.id,
    actorId: auth.session.sub,
    targetUserId: auth.session.sub,
    event: "created",
    groupName: name,
  });
  for (const uid of memberIds) {
    await emitGroupMembershipEvent({
      conversationId: group.id,
      actorId: auth.session.sub,
      targetUserId: uid,
      event: "added",
    });
  }
  const members = await db.conversation.getMembers(group.id);
  return ok(res, { ...withChatMediaUrls(group), members }, 201);
});

chatRouter.patch("/conversations/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || !(await db.conversation.isMember(conv.id, auth.session.sub))) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  const canEditProfile = await canEditGroupProfile(conv.id, auth.session.sub);
  const canManage = await canManageGroup(conv.id, auth.session.sub, auth.session.role);
  const name = req.body?.name != null ? String(req.body.name).trim() : undefined;
  const description =
    req.body?.description === null
      ? null
      : req.body?.description != null
        ? String(req.body.description).trim().slice(0, 500)
        : undefined;
  if (name !== undefined && !name) return fail(res, "Name cannot be empty");
  if (name !== undefined && name.length > GROUP_NAME_MAX_LENGTH) {
    return fail(res, `Name cannot exceed ${GROUP_NAME_MAX_LENGTH} characters`);
  }
  if ((name !== undefined || description !== undefined) && !canEditProfile) {
    return fail(res, "Forbidden", 403);
  }
  let postPolicy: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS" | undefined;
  if (req.body?.postPolicy !== undefined) {
    if (!canManage) return fail(res, "Forbidden", 403);
    const raw = String(req.body.postPolicy).trim();
    if (!["OPEN", "ADMINS_ONLY", "ANNOUNCEMENTS"].includes(raw)) return fail(res, "Invalid postPolicy", 400);
    if (raw === "ANNOUNCEMENTS" && auth.session.role !== "ADMIN") return fail(res, "Forbidden", 403);
    postPolicy = raw as "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
  }
  const updated = await db.conversation.updateGroup(conv.id, { name, description, postPolicy });
  if (!updated) return fail(res, "Not found", 404);
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { ...withChatMediaUrls(updated), members });
});

chatRouter.post("/conversations/:id/icon", groupUpload.single("icon"), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth || !req.file) return fail(res, "icon file required");
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || !(await db.conversation.isMember(conv.id, auth.session.sub))) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  if (!(await canEditGroupProfile(conv.id, auth.session.sub))) return fail(res, "Forbidden", 403);
  deleteGroupIconFile(conv.iconPath);
  const iconPath = `groups/${req.file.filename}`;
  const updated = await db.conversation.updateGroup(conv.id, { iconPath });
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { ...withChatMediaUrls(updated!), members });
});

chatRouter.delete("/conversations/:id/icon", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || !(await db.conversation.isMember(conv.id, auth.session.sub))) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  if (!(await canEditGroupProfile(conv.id, auth.session.sub))) return fail(res, "Forbidden", 403);
  deleteGroupIconFile(conv.iconPath);
  const updated = await db.conversation.updateGroup(conv.id, { iconPath: null });
  if (!updated) return fail(res, "Not found", 404);
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { ...withChatMediaUrls(updated), members });
});

chatRouter.post("/conversations/:id/members", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || conv.slug == null) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  if (!(await canManageGroup(conv.id, auth.session.sub, auth.session.role))) return fail(res, "Forbidden", 403);
  const userId = String(req.body?.userId ?? "").trim();
  if (!userId) return fail(res, "userId required");
  const u = await db.user.findUnique({ where: { id: userId }, select: { isActive: true } });
  if (!u?.isActive) return fail(res, "User not found", 404);
  if (await db.conversation.isMember(conv.id, userId)) return fail(res, "Already a member", 400);
  const memberRole = req.body?.memberRole === "ADMIN" ? "ADMIN" : "MEMBER";
  if (memberRole === "ADMIN" && auth.session.role !== "ADMIN") {
    const myRole = await db.conversation.getMemberRole(conv.id, auth.session.sub);
    if (myRole !== "OWNER") return fail(res, "Only group owners can add admins", 403);
  }
  await db.conversation.addMember(conv.id, userId, memberRole);
  await emitGroupMembershipEvent({
    conversationId: conv.id,
    actorId: auth.session.sub,
    targetUserId: userId,
    event: "added",
  });
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { members });
});

chatRouter.delete("/conversations/:id/members/:userId", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || conv.slug == null) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  const targetId = req.params.userId;
  const isSelf = targetId === auth.session.sub;
  if (!isSelf && !(await canManageGroup(conv.id, auth.session.sub, auth.session.role))) {
    return fail(res, "Forbidden", 403);
  }
  if (!(await db.conversation.isMember(conv.id, targetId))) return fail(res, "Not a member", 404);
  const newOwnerId = await db.conversation.promoteSuccessorOwner(conv.id, targetId);
  await db.conversation.removeMember(conv.id, targetId);
  await emitGroupMembershipEvent({
    conversationId: conv.id,
    actorId: auth.session.sub,
    targetUserId: targetId,
    event: isSelf ? "left" : "removed",
  });
  if (newOwnerId) {
    await emitGroupMembershipEvent({
      conversationId: conv.id,
      actorId: targetId,
      targetUserId: newOwnerId,
      event: "owner_changed",
    });
  }
  const members = await db.conversation.getMembers(conv.id);
  if (isSelf) return ok(res, { left: true, members });
  return ok(res, { members });
});

chatRouter.patch("/conversations/:id/members/:userId", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || conv.slug == null || isTeamChannel(conv.slug)) return fail(res, "Not found", 404);
  if (isProjectChannelSlug(conv.slug) || conv.projectId) {
    return fail(res, "Project channels are managed from the project workspace", 403);
  }
  if (!(await canManageGroup(conv.id, auth.session.sub, auth.session.role))) return fail(res, "Forbidden", 403);
  const memberRole = String(req.body?.memberRole ?? "").trim() as "MEMBER" | "ADMIN" | "OWNER";
  if (!["MEMBER", "ADMIN", "OWNER"].includes(memberRole)) return fail(res, "Invalid memberRole");
  const targetId = req.params.userId;
  if (!(await db.conversation.isMember(conv.id, targetId))) return fail(res, "Not a member", 404);
  const myRole = await db.conversation.getMemberRole(conv.id, auth.session.sub);
  if (memberRole === "OWNER" && auth.session.role !== "ADMIN" && myRole !== "OWNER") {
    return fail(res, "Only owners can transfer ownership", 403);
  }
  if (memberRole === "ADMIN" && auth.session.role !== "ADMIN" && myRole !== "OWNER") {
    return fail(res, "Only owners can promote to admin", 403);
  }
  const currentRole = await db.conversation.getMemberRole(conv.id, targetId);
  if (currentRole === "OWNER" && memberRole !== "OWNER") {
    const members = await db.conversation.getMembers(conv.id);
    const owners = members.filter((m) => m.memberRole === "OWNER");
    if (owners.length <= 1) return fail(res, "Assign another owner first", 400);
  }
  await db.conversation.setMemberRole(conv.id, targetId, memberRole);
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { members });
});

chatRouter.get("/messages", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.query.conversationId ?? "").trim();
  if (!conversationId) return fail(res, "conversationId required");
  if (!(await db.conversation.isMember(conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const conv = await db.conversation.findById(conversationId);
  if (conv?.type === "INBOX") await syncInboxFromNotifications(auth.session.sub);
  let messages = await db.chatMessage.findByConversation(conversationId, auth.session.sub);
  if (conv?.type === "INBOX") {
    messages = sortInboxMessages(
      messages as Array<{ createdAt: Date; metadata?: Record<string, unknown> | null }>,
    ) as typeof messages;
  }
  await markConversationRead(conversationId, auth.session.sub);
  emitToConversation(conversationId, "chat:read", {
    conversationId,
    userId: auth.session.sub,
    lastReadAt: new Date().toISOString(),
  });
  return ok(res, { messages, pinned: messages.filter((m) => m.isPinned) });
});

chatRouter.get("/messages/thread", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.query.conversationId ?? "").trim();
  const rootMessageId = String(req.query.rootMessageId ?? "").trim();
  if (!conversationId || !rootMessageId) return fail(res, "conversationId and rootMessageId required");
  if (!(await db.conversation.isMember(conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const list = await db.chatMessage.findByThreadRoot(conversationId, rootMessageId, auth.session.sub);
  if (!list.some((m) => m.id === rootMessageId)) return fail(res, "Not found", 404);
  return ok(res, { messages: list, rootMessageId });
});

chatRouter.post("/messages", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const body = String(req.body?.body ?? "").trim();
  const conversationId = String(req.body?.conversationId ?? "").trim();
  if (!body || !conversationId) return fail(res, "body and conversationId required");
  if (!(await canPostInGroup(conversationId, auth.session.sub, auth.session.role))) {
    return fail(res, "You cannot post in this channel", 403);
  }
  const members = await db.conversation.getMembers(conversationId);
  const mentionable = members.map((m) => ({
    id: m.userId,
    fullName: m.user.fullName,
    email: m.user.email,
  }));
  const mentionedUserIds = parseMentionUserIds(body, mentionable);
  const sender = await db.user.findUnique({
    where: { id: auth.session.sub },
    select: { fullName: true },
  });
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const created = await db.chatMessage.create({
    conversationId,
    senderId: auth.session.sub,
    body,
    replyToId: req.body?.replyToId ? String(req.body.replyToId) : null,
    threadRootId: threadCheck.threadRootId,
    metadata: mentionedUserIds.length ? { mentionedUserIds } : null,
  });
  await markConversationRead(conversationId, auth.session.sub);
  emitToConversation(conversationId, "chat:message", { conversationId, message: created });
  for (const m of members) {
    if (m.userId === auth.session.sub) continue;
    if (isUserOnline(m.userId)) {
      await db.chatMessageReceipt.markDelivered(created.id, m.userId);
    }
  }
  await emitReceiptUpdates(conversationId, [created.id]);
  if (mentionedUserIds.length) {
    await notifyChatMentions(conversationId, auth.session.sub, body, sender?.fullName ?? "Someone");
  }
  return ok(res, created, 201);
});

chatRouter.post("/messages/upload", upload.single("file"), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth || !req.file) return fail(res, "file required");
  const conversationId = String(req.body?.conversationId ?? "").trim();
  if (!(await canPostInGroup(conversationId, auth.session.sub, auth.session.role))) {
    return fail(res, "You cannot post in this channel", 403);
  }
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const isVoice = req.file.mimetype.startsWith("audio/");
  const localPath = path.join(uploadDir, req.file.filename);

  let storagePath = req.file.filename;
  let googleFileId: string | null = null;
  let fileUrl: string | null = null;

  if (isDriveEnabled()) {
    if (!isDriveUploadReady()) {
      await unlink(localPath).catch(() => undefined);
      return fail(
        res,
        "Google Drive uploads require GOOGLE_DRIVE_SHARED_DRIVE_ID. Add a Shared Drive and set it in backend/.env.",
        503,
      );
    }
    try {
      const buffer = await readFile(localPath);
      const chatParent = getDriveChatFolderId() ?? (await getEffectiveDriveRootFolderId());
      const record = await storeFileOnDrive({
        buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        uploadedBy: auth.session.sub,
        parentFolderId: chatParent,
      });
      googleFileId = record.googleFileId;
      fileUrl = record.webViewLink;
      storagePath = record.googleFileId;
      await unlink(localPath).catch(() => undefined);
    } catch (error) {
      await unlink(localPath).catch(() => undefined);
      const status = error instanceof DriveSetupError ? 503 : 502;
      return fail(res, error instanceof Error ? error.message : "Drive upload failed", status);
    }
  } else {
    await unlink(localPath).catch(() => undefined);
    return fail(res, "Google Drive is not configured for file uploads", 503);
  }

  const created = await db.chatMessage.create({
    conversationId,
    senderId: auth.session.sub,
    body: isVoice ? "Voice message" : `📎 ${req.file.originalname}`,
    messageType: isVoice ? "VOICE" : "FILE",
    threadRootId: threadCheck.threadRootId,
  });
  await db.chatMessage.addAttachment(created.id, {
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    storagePath,
    googleFileId,
    fileUrl,
  });
  const full = await db.chatMessage.findById(created.id, auth.session.sub);
  emitToConversation(conversationId, "chat:message", { conversationId, message: full });
  for (const m of await db.conversation.getMembers(conversationId)) {
    if (m.userId === auth.session.sub) continue;
    if (isUserOnline(m.userId)) await db.chatMessageReceipt.markDelivered(created.id, m.userId);
  }
  if (full) await emitReceiptUpdates(conversationId, [created.id]);
  return ok(res, full, 201);
});

chatRouter.patch("/messages/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg || msg.senderId !== auth.session.sub) return fail(res, "Forbidden", 403);
  if (msg.deletedAt) return fail(res, "Deleted messages cannot be edited", 400);
  const bodyPatch = req.body?.body != null ? String(req.body.body).trim() : undefined;
  if (bodyPatch !== undefined) {
    const ageMs = Date.now() - new Date(msg.createdAt).getTime();
    if (ageMs > 15 * 60 * 1000) return fail(res, "Edit window expired (15 minutes)", 400);
    if (!bodyPatch) return fail(res, "Message body required", 400);
    if (bodyPatch !== msg.body) {
      await db.chatMessage.logEdit(msg.id, auth.session.sub, msg.body, bodyPatch);
    }
  }
  const updated = await db.chatMessage.update(req.params.id, {
    body: bodyPatch,
    isPinned: req.body?.isPinned != null ? Boolean(req.body.isPinned) : undefined,
  });
  const full = updated ? await db.chatMessage.findById(req.params.id, auth.session.sub) : null;
  if (msg.conversationId && full) emitToConversation(msg.conversationId, "chat:message:updated", { message: full });
  return ok(res, full);
});

chatRouter.delete("/messages/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg) return fail(res, "Not found", 404);
  const scope = String(req.body?.scope ?? req.query.scope ?? "everyone").toLowerCase();
  if (!["me", "everyone"].includes(scope)) return fail(res, "Invalid delete scope", 400);
  if (!msg.conversationId) return fail(res, "Invalid message", 400);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);

  if (scope === "me") {
    await db.chatMessage.deleteForMe(req.params.id, auth.session.sub);
    emitToUser(auth.session.sub, "chat:message:hidden", { messageId: req.params.id, conversationId: msg.conversationId });
    return ok(res, { deleted: true, scope: "me" });
  }

  const isOwner = msg.senderId === auth.session.sub;
  const isModerator = auth.session.role === "ADMIN";
  if (!isOwner && !isModerator) return fail(res, "Forbidden", 403);
  if (isOwner) {
    const ageMs = Date.now() - new Date(msg.createdAt).getTime();
    if (ageMs > 15 * 60 * 1000) return fail(res, "Delete for everyone window expired (15 minutes)", 400);
  }
  const full = await db.chatMessage.deleteForEveryone(req.params.id, auth.session.sub);
  if (isModerator && !isOwner) {
    await logChatModeration({
      actorId: auth.session.sub,
      action: "deleted a chat message",
      conversationId: msg.conversationId,
      messageId: msg.id,
      targetUserId: msg.senderId,
      metadata: { preview: msg.body.slice(0, 120) },
    });
  }
  if (msg.conversationId && full) emitToConversation(msg.conversationId, "chat:message:updated", { message: full });
  return ok(res, { deleted: true, scope: "everyone", message: full });
});

chatRouter.post("/messages/:id/reactions", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg?.conversationId) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);

  const emojiRaw = req.body?.emoji;
  let updated;
  if (emojiRaw === null || emojiRaw === "") {
    await db.chatMessage.setReaction(req.params.id, auth.session.sub, null);
    updated = await db.chatMessage.findById(req.params.id, auth.session.sub);
  } else {
    const emoji = String(emojiRaw).trim();
    if (!emoji) return fail(res, "emoji required");
    updated = await db.chatMessage.toggleReaction(req.params.id, auth.session.sub, emoji);
    if (updated) updated = await db.chatMessage.findById(req.params.id, auth.session.sub);
  }

  emitToConversation(msg.conversationId, "chat:reaction", { message: updated });
  return ok(res, updated);
});

chatRouter.post("/conversations/:id/read", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (!(await db.conversation.isMember(req.params.id, auth.session.sub))) return fail(res, "Forbidden", 403);
  await markConversationRead(req.params.id, auth.session.sub);
  emitToConversation(req.params.id, "chat:read", {
    conversationId: req.params.id,
    userId: auth.session.sub,
    lastReadAt: new Date().toISOString(),
  });
  return ok(res, { read: true });
});

chatRouter.post("/messages/:id/delivered", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg?.conversationId) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  if (msg.senderId === auth.session.sub) return ok(res, { receiptStatus: await db.chatMessageReceipt.getStatusForMessage(msg.id) });
  const receiptStatus = await db.chatMessageReceipt.markDelivered(msg.id, auth.session.sub);
  await emitReceiptUpdates(msg.conversationId, [msg.id]);
  return ok(res, { receiptStatus });
});

chatRouter.get("/messages/:id/info", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id, auth.session.sub);
  if (!msg?.conversationId) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const [receiptStatus, recipients] = await Promise.all([
    db.chatMessageReceipt.getStatusForMessage(msg.id),
    db.chatMessageReceipt.listForMessage(msg.id),
  ]);
  return ok(res, {
    message: {
      id: msg.id,
      body: msg.body,
      messageType: msg.messageType,
      senderId: msg.senderId,
      senderName: msg.sender.fullName,
      createdAt: msg.createdAt,
      editedAt: msg.editedAt,
      deletedAt: msg.deletedAt ?? null,
      isPinned: msg.isPinned,
    },
    receiptStatus,
    recipients,
  });
});

chatRouter.post("/messages/:id/star", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id);
  if (!msg?.conversationId) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const isStarred = await db.chatMessageStar.toggle(req.params.id, auth.session.sub);
  const updated = await db.chatMessage.findById(req.params.id, auth.session.sub);
  if (msg.conversationId) emitToConversation(msg.conversationId, "chat:message:updated", { message: updated });
  return ok(res, { isStarred, message: updated });
});

chatRouter.post("/messages/:id/forward", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const original = await db.chatMessage.findById(req.params.id);
  if (!original?.conversationId) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(original.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const targetId = String(req.body?.conversationId ?? "").trim();
  if (!targetId) return fail(res, "conversationId required");
  if (!(await db.conversation.isMember(targetId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const sender = await db.user.findUnique({ where: { id: original.senderId }, select: { fullName: true } });
  const forwardedBody = `↪ ${sender?.fullName ?? "Someone"}: ${original.body}`;
  const created = await db.chatMessage.create({
    conversationId: targetId,
    senderId: auth.session.sub,
    body: forwardedBody,
    metadata: {
      forwardedFromMessageId: original.id,
      forwardedFromConversationId: original.conversationId,
    },
  });
  await markConversationRead(targetId, auth.session.sub);
  emitToConversation(targetId, "chat:message", { conversationId: targetId, message: created });
  return ok(res, created, 201);
});

chatRouter.post("/messages/:id/create-task", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const sourceId = String(req.params.id);
  const source = await db.chatMessage.findById(sourceId, auth.session.sub);
  if (!source?.conversationId) return fail(res, "Not found", 404);
  if (source.deletedAt) return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(source.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);

  const conv = await db.conversation.findById(source.conversationId);
  if (!conv || conv.type === "INBOX") return fail(res, "Cannot create tasks from this conversation", 400);

  if (source.messageType === "SYSTEM" || source.messageType === "TASK_CARD" || source.messageType === "POLL") {
    return fail(res, "This message cannot be turned into a task", 400);
  }
  const meta = source.metadata && typeof source.metadata === "object" ? (source.metadata as Record<string, unknown>) : {};
  if (typeof meta.convertedToTaskId === "string" && meta.convertedToTaskId) {
    return fail(res, "A task was already created from this message", 400);
  }

  const rawTitle = req.body?.title != null ? String(req.body.title).trim() : "";
  const firstLine = source.body.split("\n").map((l) => l.trim()).find(Boolean) ?? source.body;
  const title = (rawTitle || firstLine).slice(0, 191);
  if (!title) return fail(res, "Title required", 400);

  const assigneeId = req.body?.assigneeId ? String(req.body.assigneeId).trim() : null;
  const projectId = req.body?.projectId ? String(req.body.projectId).trim() : null;
  const dueDate = req.body?.dueDate ? new Date(String(req.body.dueDate)) : null;
  const priority = ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(String(req.body?.priority))
    ? String(req.body.priority)
    : "MEDIUM";

  if (projectId) {
    const project = await getProjectAccessInfo(projectId);
    if (!project) return fail(res, "Project not found", 404);
    if (!(await canViewProject(auth, project))) return fail(res, "Forbidden", 403);
  }

  const description = source.body.slice(0, 191) || null;

  const task = await db.task.create({
    data: {
      title,
      description,
      status: "TODO",
      priority,
      dueDate: dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null,
      estimatedHours: null,
      assigneeId: assigneeId || null,
      projectId: projectId || null,
      createdById: auth.session.sub,
    },
  });

  const memberSet = new Set<string>();
  if (assigneeId) memberSet.add(assigneeId);
  memberSet.add(auth.session.sub);
  if (source.senderId !== auth.session.sub) memberSet.add(source.senderId);
  const members = [...memberSet].map((userId, i) => ({
    userId,
    role: userId === auth.session.sub ? ("OWNER" as const) : ("CONTRIBUTOR" as const),
    sortOrder: i,
  }));
  if (members.length) await taskCollaborators.replaceForTask(task.id, members);

  await db.activityLog.create({
    data: {
      userId: auth.session.sub,
      action: `created task "${task.title}" from chat`,
      entityType: "TASK",
      entityId: task.id,
    },
  });

  if (task.assigneeId && task.assigneeId !== auth.session.sub) {
    await notifyUsers([task.assigneeId], {
      title: "New task assigned",
      message: `Task "${task.title}" has been assigned to you.`,
      type: "INFO",
      url: `/tasks/${task.id}`,
      category: "task",
    });
  }

  let projectName: string | null = null;
  if (projectId && task.projectId) {
    const p = await db.project.findUnique({ where: { id: task.projectId } });
    if (p && typeof p === "object" && "name" in p) projectName = String((p as { name: string }).name);
  }

  const cardMetadata: Record<string, unknown> = {
    taskId: task.id,
    taskTitle: task.title,
    taskStatus: task.status,
    projectId: task.projectId,
    projectName,
    dueDate: task.dueDate ? task.dueDate.toISOString() : null,
  };

  const card = await db.chatMessage.create({
    conversationId: source.conversationId,
    senderId: auth.session.sub,
    body: `📋 ${task.title}`,
    messageType: "TASK_CARD",
    replyToId: source.id,
    threadRootId: source.threadRootId ?? null,
    metadata: cardMetadata,
  });

  await db.taskChatLink.create({
    taskId: task.id,
    messageId: card.id,
    sourceMessageId: source.id,
    conversationId: source.conversationId,
    createdById: auth.session.sub,
  });

  const updatedSource = await db.chatMessage.mergeMetadata(source.id, { convertedToTaskId: task.id });
  const fullCard = await db.chatMessage.findById(card.id, auth.session.sub);

  await markConversationRead(source.conversationId, auth.session.sub);
  if (fullCard) {
    emitToConversation(source.conversationId, "chat:message", { conversationId: source.conversationId, message: fullCard });
    for (const m of await db.conversation.getMembers(source.conversationId)) {
      if (m.userId === auth.session.sub) continue;
      if (isUserOnline(m.userId)) await db.chatMessageReceipt.markDelivered(fullCard.id, m.userId);
    }
    await emitReceiptUpdates(source.conversationId, [fullCard.id]);
  }
  if (updatedSource) {
    emitToConversation(source.conversationId, "chat:message:updated", { message: updatedSource });
  }

  return ok(res, { task, message: fullCard }, 201);
});

async function postRichMessage(
  auth: { session: { sub: string; role: string } },
  conversationId: string,
  body: string,
  messageType: string,
  metadata: Record<string, unknown>,
  threadRootId?: string | null,
) {
  if (!(await canPostInGroup(conversationId, auth.session.sub, auth.session.role))) {
    return { error: "You cannot post in this channel" as const };
  }
  const created = await db.chatMessage.create({
    conversationId,
    senderId: auth.session.sub,
    body,
    messageType,
    threadRootId: threadRootId ?? null,
    metadata,
  });
  await markConversationRead(conversationId, auth.session.sub);
  const full = await db.chatMessage.findById(created.id, auth.session.sub);
  if (full) {
    emitToConversation(conversationId, "chat:message", { conversationId, message: full });
    for (const m of await db.conversation.getMembers(conversationId)) {
      if (m.userId === auth.session.sub) continue;
      if (isUserOnline(m.userId)) await db.chatMessageReceipt.markDelivered(created.id, m.userId);
    }
    await emitReceiptUpdates(conversationId, [created.id]);
  }
  return { message: full };
}

chatRouter.post("/messages/poll", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.body?.conversationId ?? "").trim();
  const question = String(req.body?.question ?? "").trim();
  if (!conversationId || !question) return fail(res, "conversationId and question required", 400);
  const options = buildPollOptions(req.body?.options);
  if (options.length < 2) return fail(res, "At least 2 poll options required", 400);
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const result = await postRichMessage(
    auth,
    conversationId,
    `📊 ${question}`,
    "POLL",
    { question, options, votes: {} },
    threadCheck.threadRootId,
  );
  if ("error" in result) return fail(res, String(result.error), 403);
  return ok(res, result.message, 201);
});

chatRouter.post("/messages/:id/poll/vote", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id, auth.session.sub);
  if (!msg?.conversationId || msg.messageType !== "POLL") return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const optionId = String(req.body?.optionId ?? "").trim();
  const meta = (msg.metadata ?? {}) as Record<string, unknown>;
  const options = Array.isArray(meta.options) ? (meta.options as Array<{ id: string; text: string }>) : [];
  const validIds = new Set(options.map((o) => String(o.id)));
  if (!validIds.has(optionId)) return fail(res, "Invalid option", 400);
  const votes = normalizePollVote(meta.votes, auth.session.sub, optionId, validIds);
  const updated = await db.chatMessage.mergeMetadata(msg.id, { votes });
  const full = updated ? await db.chatMessage.findById(msg.id, auth.session.sub) : null;
  if (msg.conversationId && full) {
    emitToConversation(msg.conversationId, "chat:message:updated", { message: full });
  }
  return ok(res, full);
});

chatRouter.get("/messages/:id/poll/votes", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const msg = await db.chatMessage.findById(req.params.id, auth.session.sub);
  if (!msg?.conversationId || msg.messageType !== "POLL") return fail(res, "Not found", 404);
  if (!(await db.conversation.isMember(msg.conversationId, auth.session.sub))) return fail(res, "Forbidden", 403);
  const meta = (msg.metadata ?? {}) as Record<string, unknown>;
  const options = Array.isArray(meta.options) ? (meta.options as Array<{ id: string; text: string }>) : [];
  const votes =
    meta.votes && typeof meta.votes === "object" && !Array.isArray(meta.votes)
      ? (meta.votes as Record<string, string>)
      : {};
  const voterIds = Object.keys(votes);
  const users = voterIds.length
    ? await Promise.all(
        voterIds.map((id) =>
          db.user.findUnique({
            where: { id },
            select: { id: true, fullName: true, avatarPath: true },
          }),
        ),
      )
    : [];
  const byUser = new Map(users.filter(Boolean).map((u) => [u!.id, u!]));
  const optionResults = options.map((opt) => ({
    id: opt.id,
    text: opt.text,
    voters: voterIds
      .filter((userId) => votes[userId] === opt.id)
      .map((userId) => ({
        userId,
        fullName: byUser.get(userId)?.fullName ?? "Unknown",
        avatarPath: byUser.get(userId)?.avatarPath ?? null,
      })),
  }));
  return ok(res, {
    pollId: msg.id,
    question: typeof meta.question === "string" ? meta.question : "Poll",
    totalVotes: voterIds.length,
    options: optionResults,
  });
});

chatRouter.post("/messages/sticker", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.body?.conversationId ?? "").trim();
  const emoji = String(req.body?.emoji ?? "").trim().slice(0, 16);
  if (!conversationId || !emoji) return fail(res, "conversationId and emoji required", 400);
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const result = await postRichMessage(
    auth,
    conversationId,
    emoji,
    "STICKER",
    { emoji, pack: "default" },
    threadCheck.threadRootId,
  );
  if ("error" in result) return fail(res, String(result.error), 403);
  return ok(res, result.message, 201);
});

chatRouter.post("/messages/reminder", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.body?.conversationId ?? "").trim();
  const title = String(req.body?.title ?? "").trim();
  const remindAtRaw = req.body?.remindAt;
  if (!conversationId || !title) return fail(res, "conversationId and title required", 400);
  const remindAt = remindAtRaw ? new Date(String(remindAtRaw)) : null;
  if (!remindAt || Number.isNaN(remindAt.getTime())) return fail(res, "Valid remindAt required", 400);
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const note = req.body?.note != null ? String(req.body.note).trim().slice(0, 500) : null;
  const result = await postRichMessage(
    auth,
    conversationId,
    `🔔 ${title}`,
    "REMINDER_CARD",
    { title, remindAt: remindAt.toISOString(), note },
    threadCheck.threadRootId,
  );
  if ("error" in result) return fail(res, String(result.error), 403);
  return ok(res, result.message, 201);
});

chatRouter.post("/messages/share-task", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.body?.conversationId ?? "").trim();
  const taskId = String(req.body?.taskId ?? "").trim();
  if (!conversationId || !taskId) return fail(res, "conversationId and taskId required", 400);
  if (!(await canPostInGroup(conversationId, auth.session.sub, auth.session.role))) {
    return fail(res, "You cannot post in this channel", 403);
  }
  const taskAccess = await getTaskForAccess(taskId);
  if (!taskAccess) return fail(res, "Task not found", 404);
  if (!(await canAccessTask(auth, taskAccess, taskId))) return fail(res, "Forbidden", 403);
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task || typeof task !== "object" || !("title" in task)) return fail(res, "Task not found", 404);
  const t = task as {
    id: string;
    title: string;
    status: string;
    projectId?: string | null;
    dueDate?: Date | null;
  };
  let projectName: string | null = null;
  if (t.projectId) {
    const p = await db.project.findUnique({ where: { id: t.projectId } });
    if (p && typeof p === "object" && "name" in p) projectName = String((p as { name: string }).name);
  }
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const result = await postRichMessage(
    auth,
    conversationId,
    `📋 ${t.title}`,
    "TASK_CARD",
    {
      taskId: t.id,
      taskTitle: t.title,
      taskStatus: t.status,
      projectId: t.projectId,
      projectName,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    },
    threadCheck.threadRootId,
  );
  if ("error" in result) return fail(res, String(result.error), 403);
  return ok(res, result.message, 201);
});

chatRouter.post("/messages/share-project", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const conversationId = String(req.body?.conversationId ?? "").trim();
  const projectId = String(req.body?.projectId ?? "").trim();
  if (!conversationId || !projectId) return fail(res, "conversationId and projectId required", 400);
  if (!(await canPostInGroup(conversationId, auth.session.sub, auth.session.role))) {
    return fail(res, "You cannot post in this channel", 403);
  }
  const project = await getProjectAccessInfo(projectId);
  if (!project) return fail(res, "Project not found", 404);
  if (!(await canViewProject(auth, project))) return fail(res, "Forbidden", 403);
  const row = await db.project.findUnique({ where: { id: projectId } });
  const name = row && typeof row === "object" && "name" in row ? String((row as { name: string }).name) : "Project";
  const status = row && typeof row === "object" && "status" in row ? String((row as { status: string }).status) : "PLANNING";
  const progress =
    row && typeof row === "object" && "progress" in row && (row as { progress?: number }).progress != null
      ? Number((row as { progress: number }).progress)
      : null;
  const threadCheck = await validatedThreadRootId(conversationId, req.body?.threadRootId);
  if (!threadCheck.ok) return fail(res, threadCheck.message, 400);
  const result = await postRichMessage(
    auth,
    conversationId,
    `📁 ${name}`,
    "PROJECT_CARD",
    { projectId, projectName: name, status, progress },
    threadCheck.threadRootId,
  );
  if ("error" in result) return fail(res, String(result.error), 403);
  return ok(res, result.message, 201);
});

const STATUS_BG = ["#7c3aed", "#db2777", "#0891b2", "#059669", "#d97706", "#4f46e5"];

chatRouter.get("/statuses", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  await db.chatStatus.purgeExpired();
  const rings = await db.chatStatus.listRings(auth.session.sub);
  return ok(res, { rings: rings.map((r) => serializeRing(r, auth.session.sub)) });
});

chatRouter.get("/statuses/user/:userId", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const userId = String(req.params.userId);
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } });
  if (!target?.isActive) return fail(res, "Not found", 404);
  const items = await db.chatStatus.listForUser(userId, auth.session.sub);
  if (!items.length) return ok(res, { user: null, items: [] });
  const first = items[0]!;
  return ok(res, {
    user: {
      id: userId,
      fullName: first.fullName ?? "",
      avatarUrl: getAvatarUrl(first.avatarPath),
      online: isUserOnline(userId),
    },
    items: items.map((s) => serializeStatus(s, auth.session.sub)),
  });
});

chatRouter.get("/statuses/:id/viewers", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const viewers = await db.chatStatus.listViewers(req.params.id, auth.session.sub);
  if (!viewers.length) {
    const owned = await db.chatStatus.findById(req.params.id, auth.session.sub);
    if (!owned || owned.userId !== auth.session.sub) return fail(res, "Forbidden", 403);
  }
  return ok(res, {
    viewers: viewers.map((v) => ({
      userId: v.userId,
      fullName: v.fullName,
      avatarUrl: getAvatarUrl(v.avatarPath),
      viewedAt: v.viewedAt.toISOString(),
    })),
  });
});

chatRouter.post("/statuses", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const body = String(req.body?.body ?? "").trim();
  if (!body || body.length > 500) return fail(res, "body required (max 500 chars)");
  const bgColor =
    typeof req.body?.bgColor === "string" && req.body.bgColor
      ? String(req.body.bgColor).slice(0, 32)
      : STATUS_BG[Math.floor(Math.random() * STATUS_BG.length)];
  const created = await db.chatStatus.create({
    userId: auth.session.sub,
    type: "TEXT",
    body,
    bgColor,
  });
  if (!created) return fail(res, "Could not create status");
  emitStatusUpdate({ userId: auth.session.sub });
  return ok(res, serializeStatus(created, auth.session.sub), 201);
});

chatRouter.post("/statuses/upload", upload.single("file"), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (!req.file) return fail(res, "file required");
  const mime = req.file.mimetype ?? "";
  const type = mime.startsWith("video/") ? "VIDEO" : mime.startsWith("image/") ? "IMAGE" : null;
  if (!type) return fail(res, "Only image or video files allowed");
  const caption = String(req.body?.body ?? "").trim().slice(0, 500) || null;
  const created = await db.chatStatus.create({
    userId: auth.session.sub,
    type,
    body: caption,
    mediaPath: req.file.filename,
  });
  if (!created) return fail(res, "Could not create status");
  emitStatusUpdate({ userId: auth.session.sub });
  return ok(res, serializeStatus(created, auth.session.sub), 201);
});

chatRouter.post("/statuses/:id/view", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const updated = await db.chatStatus.markViewed(req.params.id, auth.session.sub);
  if (!updated) return fail(res, "Not found", 404);
  if (updated.userId !== auth.session.sub) {
    emitStatusUpdate({ userId: updated.userId, statusId: updated.id });
  }
  return ok(res, serializeStatus(updated, auth.session.sub));
});

chatRouter.post("/statuses/:id/reactions", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const emoji = String(req.body?.emoji ?? "").trim().slice(0, 8);
  if (!emoji) return fail(res, "emoji required");
  const status = await db.chatStatus.findById(req.params.id, auth.session.sub);
  if (!status) return fail(res, "Not found", 404);
  const reactions = await db.chatStatus.toggleReaction(req.params.id, auth.session.sub, emoji);
  emitStatusUpdate({ userId: status.userId, statusId: status.id });
  return ok(res, { reactions });
});

chatRouter.delete("/statuses/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const okDel = await db.chatStatus.delete(req.params.id, auth.session.sub);
  if (!okDel) return fail(res, "Not found", 404);
  emitStatusUpdate({ userId: auth.session.sub });
  return ok(res, { deleted: true });
});

chatRouter.get("/admin/overview", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const channels = await db.conversation.listAllChannelsForAdmin();
  const activity = await db.chatModerationLog.findRecent(20);
  return ok(res, {
    channelCount: channels.length,
    announcementCount: channels.filter((c) => c.postPolicy === "ANNOUNCEMENTS").length,
    recentActivity: activity,
  });
});

chatRouter.get("/admin/conversations", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const channels = await db.conversation.listAllChannelsForAdmin();
  return ok(res, { channels: channels.map((c) => withChatMediaUrls(c)) });
});

chatRouter.get("/admin/activity", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const activity = await db.chatModerationLog.findRecent(limit);
  return ok(res, { activity });
});

chatRouter.post("/admin/conversations/announcements", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > GROUP_NAME_MAX_LENGTH) {
    return fail(res, `Channel name required (max ${GROUP_NAME_MAX_LENGTH} chars)`, 400);
  }
  const description =
    req.body?.description != null && String(req.body.description).trim()
      ? String(req.body.description).trim().slice(0, 500)
      : null;
  const rawIds = Array.isArray(req.body?.memberIds) ? (req.body.memberIds as unknown[]) : undefined;
  const memberIds = rawIds?.map((id) => String(id).trim()).filter(Boolean);
  const channel = await db.conversation.createAnnouncementChannel({
    name,
    description,
    createdById: auth.session.sub,
    memberIds,
  });
  await logChatModeration({
    actorId: auth.session.sub,
    action: `created announcement channel "${name}"`,
    conversationId: channel.id,
  });
  const members = await db.conversation.getMembers(channel.id);
  return ok(res, { ...withChatMediaUrls(channel), members }, 201);
});

chatRouter.patch("/admin/conversations/:id", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || conv.type !== "CHANNEL") return fail(res, "Not found", 404);
  const name = req.body?.name != null ? String(req.body.name).trim() : undefined;
  const description =
    req.body?.description === null
      ? null
      : req.body?.description != null
        ? String(req.body.description).trim().slice(0, 500)
        : undefined;
  if (name !== undefined && !name) return fail(res, "Name cannot be empty", 400);
  if (name !== undefined && name.length > GROUP_NAME_MAX_LENGTH) {
    return fail(res, `Name cannot exceed ${GROUP_NAME_MAX_LENGTH} characters`, 400);
  }
  let postPolicy: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS" | undefined;
  if (req.body?.postPolicy !== undefined) {
    const raw = String(req.body.postPolicy).trim();
    if (!["OPEN", "ADMINS_ONLY", "ANNOUNCEMENTS"].includes(raw)) return fail(res, "Invalid postPolicy", 400);
    postPolicy = raw as "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
  }
  const updated = await db.conversation.updateGroup(conv.id, { name, description, postPolicy });
  if (postPolicy === "ANNOUNCEMENTS") await db.conversation.syncAnnouncementMembers();
  if (updated) {
    await logChatModeration({
      actorId: auth.session.sub,
      action: "updated channel settings",
      conversationId: conv.id,
      metadata: { name: updated.name, postPolicy: updated.postPolicy },
    });
  }
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { ...withChatMediaUrls(updated!), members });
});

chatRouter.delete("/admin/conversations/:id/members/:userId", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const conv = await db.conversation.findById(req.params.id);
  if (!conv || conv.type !== "CHANNEL") return fail(res, "Not found", 404);
  const targetId = req.params.userId;
  if (!(await db.conversation.isMember(conv.id, targetId))) return fail(res, "Not a member", 404);
  await db.conversation.removeMember(conv.id, targetId);
  await logChatModeration({
    actorId: auth.session.sub,
    action: "removed a member from channel",
    conversationId: conv.id,
    targetUserId: targetId,
  });
  const members = await db.conversation.getMembers(conv.id);
  return ok(res, { members });
});
