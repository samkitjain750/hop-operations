import type { RowDataPacket } from "mysql2";
import { query } from "@/lib/db/connection.js";
import { isUserOnline } from "@/lib/socket.js";

function escapeLike(q: string) {
  return `%${q.replace(/[%_\\]/g, "\\$&")}%`;
}

function snippet(text: string, q: string, max = 100) {
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const idx = lower.indexOf(needle);
  if (idx < 0) return text.slice(0, max);
  const start = Math.max(0, idx - 36);
  const end = Math.min(text.length, start + max);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return prefix + text.slice(start, end) + suffix;
}

function conversationTitle(row: RowDataPacket) {
  const type = String(row.conversationType);
  if (type === "DM" && row.dmPeerName) return String(row.dmPeerName);
  return String(row.conversationName ?? "Chat");
}

export async function searchChat(userId: string, q: string) {
  const like = escapeLike(q);
  const limit = 12;

  const [messageRows, mediaRows, peopleRows, channelRows] = await Promise.all([
    query<RowDataPacket>(
      `SELECT m.id, m.conversationId, m.body, m.messageType, m.threadRootId, m.createdAt,
        s.fullName AS senderFullName, c.name AS conversationName, c.type AS conversationType, c.slug,
        (SELECT u.fullName FROM \`ChatConversationMember\` cm2
         INNER JOIN \`User\` u ON u.id = cm2.userId
         WHERE cm2.conversationId = c.id AND cm2.userId != ? AND c.type = 'DM' LIMIT 1) AS dmPeerName
       FROM \`ChatMessage\` m
       INNER JOIN \`ChatConversationMember\` cm ON cm.conversationId = m.conversationId AND cm.userId = ?
       INNER JOIN \`ChatConversation\` c ON c.id = m.conversationId
       INNER JOIN \`User\` s ON s.id = m.senderId
       WHERE m.deletedAt IS NULL AND m.body LIKE ?
       ORDER BY m.createdAt DESC
       LIMIT ?`,
      [userId, userId, like, limit],
    ),
    query<RowDataPacket>(
      `SELECT a.id AS attachmentId, a.fileName, a.mimeType, a.storagePath,
        m.id AS messageId, m.conversationId, m.createdAt, m.messageType,
        c.name AS conversationName, c.type AS conversationType, c.slug,
        (SELECT u.fullName FROM \`ChatConversationMember\` cm2
         INNER JOIN \`User\` u ON u.id = cm2.userId
         WHERE cm2.conversationId = c.id AND cm2.userId != ? AND c.type = 'DM' LIMIT 1) AS dmPeerName
       FROM \`ChatAttachment\` a
       INNER JOIN \`ChatMessage\` m ON m.id = a.messageId AND m.deletedAt IS NULL
       INNER JOIN \`ChatConversationMember\` cm ON cm.conversationId = m.conversationId AND cm.userId = ?
       INNER JOIN \`ChatConversation\` c ON c.id = m.conversationId
       WHERE a.fileName LIKE ?
       ORDER BY m.createdAt DESC
       LIMIT ?`,
      [userId, userId, like, limit],
    ),
    query<RowDataPacket>(
      `SELECT id, fullName, email, avatarPath FROM \`User\`
       WHERE isActive = 1 AND id != ? AND (fullName LIKE ? OR email LIKE ?)
       ORDER BY fullName ASC
       LIMIT ?`,
      [userId, like, like, limit],
    ),
    query<RowDataPacket>(
      `SELECT c.id, c.name, c.type, c.slug, c.iconPath, c.description,
        (SELECT u.fullName FROM \`ChatConversationMember\` cm2
         INNER JOIN \`User\` u ON u.id = cm2.userId
         WHERE cm2.conversationId = c.id AND cm2.userId != ? AND c.type = 'DM' LIMIT 1) AS dmPeerName
       FROM \`ChatConversation\` c
       INNER JOIN \`ChatConversationMember\` cm ON cm.conversationId = c.id AND cm.userId = ?
       WHERE cm.isArchived = 0
         AND (
           c.name LIKE ? OR c.description LIKE ?
           OR EXISTS (
             SELECT 1 FROM \`ChatConversationMember\` cm2
             INNER JOIN \`User\` u ON u.id = cm2.userId
             WHERE cm2.conversationId = c.id AND cm2.userId != ? AND u.fullName LIKE ?
           )
         )
       ORDER BY c.updatedAt DESC
       LIMIT ?`,
      [userId, userId, like, like, userId, like, limit],
    ),
  ]);

  return {
    messages: messageRows.map((row) => ({
      id: String(row.id),
      conversationId: String(row.conversationId),
      body: String(row.body),
      snippet: snippet(String(row.body), q),
      messageType: String(row.messageType ?? "TEXT"),
      threadRootId: row.threadRootId != null ? String(row.threadRootId) : null,
      senderFullName: String(row.senderFullName ?? ""),
      conversationName: conversationTitle(row),
      createdAt: new Date(row.createdAt).toISOString(),
    })),
    media: mediaRows.map((row) => ({
      attachmentId: String(row.attachmentId),
      messageId: String(row.messageId),
      conversationId: String(row.conversationId),
      fileName: String(row.fileName),
      mimeType: String(row.mimeType),
      storagePath: String(row.storagePath),
      messageType: String(row.messageType ?? "FILE"),
      conversationName: conversationTitle(row),
      createdAt: new Date(row.createdAt).toISOString(),
    })),
    people: peopleRows.map((row) => ({
      id: String(row.id),
      fullName: String(row.fullName),
      email: String(row.email),
      online: isUserOnline(String(row.id)),
    })),
    channels: channelRows.map((row) => ({
      id: String(row.id),
      name: conversationTitle(row),
      type: String(row.type) as "CHANNEL" | "DM" | "INBOX",
      slug: row.slug != null ? String(row.slug) : null,
      iconUrl: row.iconPath ? `/uploads/chat/${String(row.iconPath)}` : null,
      description: row.description != null ? String(row.description) : null,
    })),
  };
}
