import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export type ReceiptStatus = {
  recipientCount: number;
  deliveredCount: number;
  seenCount: number;
};

export type ReceiptUserStatus = {
  userId: string;
  fullName: string;
  email: string;
  avatarPath: string | null;
  deliveredAt: Date | null;
  seenAt: Date | null;
  lastReadAt: Date | null;
  memberRole: "MEMBER" | "ADMIN" | "OWNER";
};

function mapReceiptStatus(row: RowDataPacket | undefined): ReceiptStatus {
  if (!row) return { recipientCount: 0, deliveredCount: 0, seenCount: 0 };
  return {
    recipientCount: Number(row.recipientCount ?? 0),
    deliveredCount: Number(row.deliveredCount ?? 0),
    seenCount: Number(row.seenCount ?? 0),
  };
}

export const chatMessageReceipts = {
  async ensureForMessage(messageId: string, conversationId: string, senderId: string, conn?: Queryable) {
    const members = await query<RowDataPacket>(
      `SELECT userId FROM \`ChatConversationMember\` WHERE conversationId = ? AND userId != ?`,
      [conversationId, senderId],
      conn,
    );
    for (const m of members) {
      await execute(
        `INSERT IGNORE INTO \`ChatMessageReceipt\` (id, messageId, userId) VALUES (?, ?, ?)`,
        [createId(), messageId, String(m.userId)],
        conn,
      );
    }
  },

  async getStatusForMessage(messageId: string, conn?: Queryable): Promise<ReceiptStatus> {
    const rows = await query<RowDataPacket>(
      `SELECT
         COUNT(*) AS recipientCount,
         SUM(CASE WHEN deliveredAt IS NOT NULL THEN 1 ELSE 0 END) AS deliveredCount,
         SUM(CASE WHEN seenAt IS NOT NULL THEN 1 ELSE 0 END) AS seenCount
       FROM \`ChatMessageReceipt\` WHERE messageId = ?`,
      [messageId],
      conn,
    );
    return mapReceiptStatus(rows[0]);
  },

  async markDelivered(messageId: string, userId: string, conn?: Queryable) {
    await execute(
      `UPDATE \`ChatMessageReceipt\`
       SET deliveredAt = COALESCE(deliveredAt, CURRENT_TIMESTAMP(3))
       WHERE messageId = ? AND userId = ?`,
      [messageId, userId],
      conn,
    );
    return this.getStatusForMessage(messageId, conn);
  },

  async markDeliveredForConversation(conversationId: string, userId: string, conn?: Queryable) {
    await execute(
      `UPDATE \`ChatMessageReceipt\` r
       INNER JOIN \`ChatMessage\` m ON m.id = r.messageId
       SET r.deliveredAt = COALESCE(r.deliveredAt, CURRENT_TIMESTAMP(3))
       WHERE m.conversationId = ? AND r.userId = ? AND m.senderId != ? AND m.deletedAt IS NULL`,
      [conversationId, userId, userId],
      conn,
    );
  },

  async markSeenForConversation(conversationId: string, userId: string, conn?: Queryable) {
    const now = new Date();
    await execute(
      `UPDATE \`ChatMessageReceipt\` r
       INNER JOIN \`ChatMessage\` m ON m.id = r.messageId
       SET r.deliveredAt = COALESCE(r.deliveredAt, CURRENT_TIMESTAMP(3)),
           r.seenAt = COALESCE(r.seenAt, CURRENT_TIMESTAMP(3))
       WHERE m.conversationId = ? AND r.userId = ? AND m.senderId != ? AND m.deletedAt IS NULL`,
      [conversationId, userId, userId],
      conn,
    );
    return now;
  },

  async getStatusesForMessages(messageIds: string[], conn?: Queryable): Promise<Map<string, ReceiptStatus>> {
    if (!messageIds.length) return new Map();
    const placeholders = messageIds.map(() => "?").join(",");
    const rows = await query<RowDataPacket>(
      `SELECT messageId,
         COUNT(*) AS recipientCount,
         SUM(CASE WHEN deliveredAt IS NOT NULL THEN 1 ELSE 0 END) AS deliveredCount,
         SUM(CASE WHEN seenAt IS NOT NULL THEN 1 ELSE 0 END) AS seenCount
       FROM \`ChatMessageReceipt\`
       WHERE messageId IN (${placeholders})
       GROUP BY messageId`,
      messageIds,
      conn,
    );
    const map = new Map<string, ReceiptStatus>();
    for (const row of rows) {
      map.set(String(row.messageId), mapReceiptStatus(row));
    }
    return map;
  },

  async listForMessage(messageId: string, conn?: Queryable): Promise<ReceiptUserStatus[]> {
    const rows = await query<RowDataPacket>(
      `       SELECT
         r.userId,
         u.fullName,
         u.email,
         u.avatarPath,
         r.deliveredAt,
         r.seenAt,
         cm.lastReadAt,
         cm.memberRole
       FROM \`ChatMessageReceipt\` r
       INNER JOIN \`User\` u ON u.id = r.userId
       INNER JOIN \`ChatMessage\` m ON m.id = r.messageId
       LEFT JOIN \`ChatConversationMember\` cm
         ON cm.conversationId = m.conversationId
         AND cm.userId = r.userId
       WHERE r.messageId = ?
       ORDER BY u.fullName ASC`,
      [messageId],
      conn,
    );
    return rows.map((row) => ({
      userId: String(row.userId),
      fullName: String(row.fullName ?? ""),
      email: String(row.email ?? ""),
      avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
      deliveredAt: row.deliveredAt ? new Date(row.deliveredAt) : null,
      seenAt: row.seenAt ? new Date(row.seenAt) : null,
      lastReadAt: row.lastReadAt ? new Date(row.lastReadAt) : null,
      memberRole: (row.memberRole ?? "MEMBER") as "MEMBER" | "ADMIN" | "OWNER",
    }));
  },
};
