import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapChatMessage } from "@/lib/db/rows.js";
import { chatMessageReceipts } from "@/lib/db/chatMessageReceipts.js";
import { chatMessageStars } from "@/lib/db/chatMessageStars.js";
import type { ReceiptStatus } from "@/lib/db/chatMessageReceipts.js";

async function enrichMessages<T extends { id: string }>(
  messages: T[],
  viewerId: string | undefined,
  conn?: Parameters<typeof chatMessageReceipts.getStatusesForMessages>[1],
) {
  if (!viewerId || !messages.length) return messages.map((m) => ({ ...m, receiptStatus: undefined as ReceiptStatus | undefined, isStarred: false }));
  const ids = messages.map((m) => m.id);
  const [statusMap, starChecks] = await Promise.all([
    chatMessageReceipts.getStatusesForMessages(ids, conn),
    Promise.all(ids.map((id) => chatMessageStars.isStarred(id, viewerId, conn))),
  ]);
  return messages.map((m, i) => ({
    ...m,
    receiptStatus: statusMap.get(m.id),
    isStarred: starChecks[i] ?? false,
  }));
}

const SELECT = `
  SELECT m.*, s.fullName AS senderFullName, s.email AS senderEmail, s.avatarPath AS senderAvatarPath,
    (SELECT m2.body FROM \`ChatMessage\` m2 WHERE m2.id = m.replyToId LIMIT 1) AS replyToBody,
    (SELECT s2.fullName
     FROM \`ChatMessage\` m2
     INNER JOIN \`User\` s2 ON s2.id = m2.senderId
     WHERE m2.id = m.replyToId
     LIMIT 1) AS replyToSenderFullName,
    (SELECT COUNT(*) FROM \`ChatMessage\` t WHERE t.threadRootId = m.id AND t.deletedAt IS NULL) AS threadReplyCount,
    (SELECT JSON_ARRAYAGG(JSON_OBJECT('userId', r.userId, 'emoji', r.emoji, 'fullName', u.fullName))
     FROM \`ChatReaction\` r INNER JOIN \`User\` u ON u.id = r.userId WHERE r.messageId = m.id) AS reactionsJson,
    (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', a.id, 'fileName', a.fileName, 'mimeType', a.mimeType, 'sizeBytes', a.sizeBytes, 'storagePath', a.storagePath))
     FROM \`ChatAttachment\` a WHERE a.messageId = m.id) AS attachmentsJson
  FROM \`ChatMessage\` m INNER JOIN \`User\` s ON s.id = m.senderId`;

const VISIBLE_MESSAGE_SQL =
  " AND (m.deletedAt IS NULL OR JSON_UNQUOTE(JSON_EXTRACT(COALESCE(m.metadata, JSON_OBJECT()), '$.deletedForEveryone')) = 'true')";

let hasCheckedDeleteTable = false;
let hasDeleteTable = false;
let hasCheckedEditTable = false;
let hasEditTable = false;

async function ensureLifecycleTables(conn?: Queryable) {
  if (!hasCheckedDeleteTable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT 1 AS ok FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ChatMessageDelete' LIMIT 1`,
      [],
      conn,
    );
    hasDeleteTable = Boolean(row);
    hasCheckedDeleteTable = true;
  }
  if (!hasCheckedEditTable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT 1 AS ok FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ChatMessageEdit' LIMIT 1`,
      [],
      conn,
    );
    hasEditTable = Boolean(row);
    hasCheckedEditTable = true;
  }
}

async function hiddenForViewerClause(viewerId?: string, conn?: Queryable) {
  if (!viewerId) return { sql: "", params: [] as string[] };
  await ensureLifecycleTables(conn);
  if (!hasDeleteTable) return { sql: "", params: [] as string[] };
  return {
    sql: " AND NOT EXISTS (SELECT 1 FROM `ChatMessageDelete` d WHERE d.messageId = m.id AND d.scope = 'ME' AND d.userId = ?)",
    params: [viewerId],
  };
}

export const chatMessages = {
  async findByConversation(conversationId: string, viewerId?: string, limit = 80, conn?: Queryable) {
    const hidden = await hiddenForViewerClause(viewerId, conn);
    const rows = await query<RowDataPacket>(
      `${SELECT} WHERE m.conversationId = ? AND m.threadRootId IS NULL${VISIBLE_MESSAGE_SQL}${hidden.sql} ORDER BY m.createdAt DESC LIMIT ?`,
      [conversationId, ...hidden.params, limit],
      conn,
    );
    const messages = rows.map(mapChatMessage).reverse();
    return enrichMessages(messages, viewerId, conn);
  },

  async findByThreadRoot(conversationId: string, rootMessageId: string, viewerId?: string, limit = 200, conn?: Queryable) {
    const hidden = await hiddenForViewerClause(viewerId, conn);
    const rows = await query<RowDataPacket>(
      `${SELECT} WHERE m.conversationId = ?
       AND (m.id = ? OR m.threadRootId = ?)
       ${VISIBLE_MESSAGE_SQL}
       ${hidden.sql}
       ORDER BY m.createdAt ASC LIMIT ?`,
      [conversationId, rootMessageId, rootMessageId, ...hidden.params, limit],
      conn,
    );
    const messages = rows.map(mapChatMessage);
    return enrichMessages(messages, viewerId, conn);
  },

  async findMany(args: { channel: "team" } | { userId: string; peerId: string; limit?: number }, conn?: Queryable) {
    const limit = "limit" in args && args.limit ? args.limit : 80;
    if ("channel" in args && args.channel === "team") {
      const rows = await query<RowDataPacket>(
        `${SELECT} WHERE m.recipientId IS NULL ORDER BY m.createdAt DESC LIMIT ?`,
        [limit],
        conn,
      );
      return rows.map(mapChatMessage).reverse();
    }
    const { userId, peerId } = args as { userId: string; peerId: string };
    const rows = await query<RowDataPacket>(
      `${SELECT} WHERE m.recipientId IS NOT NULL
       AND ((m.senderId = ? AND m.recipientId = ?) OR (m.senderId = ? AND m.recipientId = ?))
       ORDER BY m.createdAt DESC LIMIT ?`,
      [userId, peerId, peerId, userId, limit],
      conn,
    );
    return rows.map(mapChatMessage).reverse();
  },

  async findById(id: string, viewerId?: string, conn?: Queryable) {
    const hidden = await hiddenForViewerClause(viewerId, conn);
    const rows = await query<RowDataPacket>(`${SELECT} WHERE m.id = ?${VISIBLE_MESSAGE_SQL}${hidden.sql} LIMIT 1`, [id, ...hidden.params], conn);
    if (!rows[0]) return null;
    const [enriched] = await enrichMessages([mapChatMessage(rows[0])], viewerId, conn);
    return enriched ?? null;
  },

  async create(
    args: {
      conversationId: string;
      senderId: string;
      body: string;
      messageType?: string;
      replyToId?: string | null;
      threadRootId?: string | null;
      recipientId?: string | null;
      metadata?: Record<string, unknown> | null;
    },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`ChatMessage\` (id, senderId, recipientId, conversationId, body, messageType, replyToId, threadRootId, metadata, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        args.senderId,
        args.recipientId ?? null,
        args.conversationId,
        args.body,
        args.messageType ?? "TEXT",
        args.replyToId ?? null,
        args.threadRootId ?? null,
        args.metadata ? JSON.stringify(args.metadata) : null,
        now,
      ],
      conn,
    );
    await chatMessageReceipts.ensureForMessage(id, args.conversationId, args.senderId, conn);
    return (await this.findById(id, args.senderId, conn))!;
  },

  async update(id: string, data: { body?: string; isPinned?: boolean }, conn?: Queryable) {
    if (data.body !== undefined) {
      await execute(`UPDATE \`ChatMessage\` SET body = ?, editedAt = CURRENT_TIMESTAMP(3) WHERE id = ?`, [data.body, id], conn);
    }
    if (data.isPinned !== undefined) {
      await execute(`UPDATE \`ChatMessage\` SET isPinned = ? WHERE id = ?`, [data.isPinned, id], conn);
    }
    return this.findById(id, undefined, conn);
  },

  async logEdit(
    messageId: string,
    userId: string,
    beforeBody: string,
    afterBody: string,
    conn?: Queryable,
  ) {
    await ensureLifecycleTables(conn);
    if (!hasEditTable) return;
    await execute(
      "INSERT INTO `ChatMessageEdit` (id, messageId, editorUserId, beforeBody, afterBody, createdAt) VALUES (?, ?, ?, ?, ?, NOW(3))",
      [createId(), messageId, userId, beforeBody, afterBody],
      conn,
    );
  },

  async mergeMetadata(id: string, patch: Record<string, unknown>, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT metadata FROM `ChatMessage` WHERE id = ? LIMIT 1", [id], conn);
    if (!row) return null;
    let current: Record<string, unknown> = {};
    if (row.metadata != null) {
      if (typeof row.metadata === "string") {
        try {
          const p = JSON.parse(row.metadata);
          if (p && typeof p === "object" && !Array.isArray(p)) current = p as Record<string, unknown>;
        } catch {
          current = {};
        }
      } else if (typeof row.metadata === "object") {
        current = row.metadata as Record<string, unknown>;
      }
    }
    const next = { ...current, ...patch };
    await execute("UPDATE `ChatMessage` SET metadata = ? WHERE id = ?", [JSON.stringify(next), id], conn);
    return this.findById(id, undefined, conn);
  },

  async softDelete(id: string, conn?: Queryable) {
    await execute(`UPDATE \`ChatMessage\` SET deletedAt = CURRENT_TIMESTAMP(3) WHERE id = ?`, [id], conn);
    return this.findById(id, undefined, conn);
  },

  async deleteForMe(messageId: string, userId: string, conn?: Queryable) {
    await ensureLifecycleTables(conn);
    if (!hasDeleteTable) return;
    await execute(
      "INSERT IGNORE INTO `ChatMessageDelete` (id, messageId, userId, scope, createdAt) VALUES (?, ?, ?, 'ME', NOW(3))",
      [createId(), messageId, userId],
      conn,
    );
  },

  async deleteForEveryone(messageId: string, actorUserId: string, conn?: Queryable) {
    await ensureLifecycleTables(conn);
    await execute(
      `UPDATE \`ChatMessage\`
       SET body = 'This message was deleted',
           deletedAt = CURRENT_TIMESTAMP(3),
           editedAt = NULL,
           metadata = JSON_SET(COALESCE(metadata, JSON_OBJECT()), '$.deletedForEveryone', true, '$.deletedBy', ?, '$.deletedAt', DATE_FORMAT(NOW(3), '%Y-%m-%dT%H:%i:%s.%fZ'))
       WHERE id = ?`,
      [actorUserId, messageId],
      conn,
    );
    if (hasDeleteTable) {
      await execute("INSERT IGNORE INTO `ChatMessageDelete` (id, messageId, userId, scope, createdAt) VALUES (?, ?, ?, 'EVERYONE', NOW(3))", [
        createId(),
        messageId,
        actorUserId,
      ], conn);
    }
    return this.findById(messageId, undefined, conn);
  },

  async setReaction(messageId: string, userId: string, emoji: string | null, conn?: Queryable) {
    if (!emoji) {
      await execute(`DELETE FROM \`ChatReaction\` WHERE messageId = ? AND userId = ?`, [messageId, userId], conn);
      return;
    }
    const ex = await query<RowDataPacket>(
      `SELECT id FROM \`ChatReaction\` WHERE messageId = ? AND userId = ? LIMIT 1`,
      [messageId, userId],
      conn,
    );
    if (ex[0]) {
      await execute(`UPDATE \`ChatReaction\` SET emoji = ? WHERE messageId = ? AND userId = ?`, [emoji, messageId, userId], conn);
    } else {
      await execute(`INSERT INTO \`ChatReaction\` (id, messageId, userId, emoji) VALUES (?, ?, ?, ?)`, [
        createId(),
        messageId,
        userId,
        emoji,
      ], conn);
    }
  },

  /** Toggle: same emoji again removes yours; different emoji replaces yours. */
  async toggleReaction(messageId: string, userId: string, emoji: string, conn?: Queryable) {
    const trimmed = emoji.trim().slice(0, 16);
    if (!trimmed) return this.findById(messageId, undefined, conn);

    const ex = await query<RowDataPacket>(
      `SELECT id, emoji FROM \`ChatReaction\` WHERE messageId = ? AND userId = ? LIMIT 1`,
      [messageId, userId],
      conn,
    );
    if (ex[0] && String(ex[0].emoji) === trimmed) {
      await execute(`DELETE FROM \`ChatReaction\` WHERE id = ?`, [String(ex[0].id)], conn);
    } else if (ex[0]) {
      await execute(`UPDATE \`ChatReaction\` SET emoji = ? WHERE id = ?`, [trimmed, String(ex[0].id)], conn);
    } else {
      await execute(`INSERT INTO \`ChatReaction\` (id, messageId, userId, emoji) VALUES (?, ?, ?, ?)`, [
        createId(),
        messageId,
        userId,
        trimmed,
      ], conn);
    }
    return (await this.findById(messageId, undefined, conn))!;
  },

  async addAttachment(
    messageId: string,
    file: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storagePath: string;
      googleFileId?: string | null;
      fileUrl?: string | null;
    },
    conn?: Queryable,
  ) {
    await execute(
      `INSERT INTO \`ChatAttachment\` (id, messageId, fileName, mimeType, sizeBytes, storagePath, googleFileId, fileUrl)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        createId(),
        messageId,
        file.fileName,
        file.mimeType,
        file.sizeBytes,
        file.storagePath,
        file.googleFileId ?? null,
        file.fileUrl ?? null,
      ],
      conn,
    );
  },
};
