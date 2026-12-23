import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export type ChatModerationLogRow = {
  id: string;
  actorId: string;
  action: string;
  conversationId: string | null;
  messageId: string | null;
  targetUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  actorName?: string | null;
  conversationName?: string | null;
  targetName?: string | null;
};

function mapRow(row: RowDataPacket): ChatModerationLogRow {
  return {
    id: String(row.id),
    actorId: String(row.actorId),
    action: String(row.action),
    conversationId: row.conversationId != null ? String(row.conversationId) : null,
    messageId: row.messageId != null ? String(row.messageId) : null,
    targetUserId: row.targetUserId != null ? String(row.targetUserId) : null,
    metadata: row.metadata
      ? typeof row.metadata === "string"
        ? (JSON.parse(row.metadata) as Record<string, unknown>)
        : (row.metadata as Record<string, unknown>)
      : null,
    createdAt: new Date(row.createdAt),
    actorName: row.actorName != null ? String(row.actorName) : null,
    conversationName: row.conversationName != null ? String(row.conversationName) : null,
    targetName: row.targetName != null ? String(row.targetName) : null,
  };
}

export const chatModerationLogs = {
  async create(
    args: {
      actorId: string;
      action: string;
      conversationId?: string | null;
      messageId?: string | null;
      targetUserId?: string | null;
      metadata?: Record<string, unknown> | null;
    },
    conn?: Queryable,
  ) {
    const id = createId();
    await execute(
      `INSERT INTO \`ChatModerationLog\` (id, actorId, action, conversationId, messageId, targetUserId, metadata, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3))`,
      [
        id,
        args.actorId,
        args.action,
        args.conversationId ?? null,
        args.messageId ?? null,
        args.targetUserId ?? null,
        args.metadata ? JSON.stringify(args.metadata) : null,
      ],
      conn,
    );
    return id;
  },

  async findRecent(limit = 50, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT l.*,
        a.fullName AS actorName,
        c.name AS conversationName,
        t.fullName AS targetName
       FROM \`ChatModerationLog\` l
       INNER JOIN \`User\` a ON a.id = l.actorId
       LEFT JOIN \`ChatConversation\` c ON c.id = l.conversationId
       LEFT JOIN \`User\` t ON t.id = l.targetUserId
       ORDER BY l.createdAt DESC
       LIMIT ?`,
      [limit],
      conn,
    );
    return rows.map(mapRow);
  },
};
