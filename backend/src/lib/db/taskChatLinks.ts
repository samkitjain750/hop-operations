import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export type TaskChatLinkRow = {
  id: string;
  taskId: string;
  messageId: string;
  sourceMessageId: string | null;
  conversationId: string;
  createdById: string;
  createdAt: Date;
  conversationName: string;
  conversationSlug: string | null;
  conversationType: string;
};

function mapRow(row: RowDataPacket): TaskChatLinkRow {
  return {
    id: String(row.id),
    taskId: String(row.taskId),
    messageId: String(row.messageId),
    sourceMessageId: row.sourceMessageId != null ? String(row.sourceMessageId) : null,
    conversationId: String(row.conversationId),
    createdById: String(row.createdById),
    createdAt: new Date(row.createdAt),
    conversationName: String(row.conversationName ?? ""),
    conversationSlug: row.conversationSlug != null ? String(row.conversationSlug) : null,
    conversationType: String(row.conversationType ?? "CHANNEL"),
  };
}

export const taskChatLinks = {
  async create(
    args: {
      taskId: string;
      messageId: string;
      sourceMessageId: string | null;
      conversationId: string;
      createdById: string;
    },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`TaskChatLink\` (id, taskId, messageId, sourceMessageId, conversationId, createdById, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, args.taskId, args.messageId, args.sourceMessageId, args.conversationId, args.createdById, now],
      conn,
    );
    return taskChatLinks.findById(id, conn);
  },

  async findById(id: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT l.*, c.name AS conversationName, c.slug AS conversationSlug, c.type AS conversationType
       FROM \`TaskChatLink\` l
       INNER JOIN \`ChatConversation\` c ON c.id = l.conversationId
       WHERE l.id = ? LIMIT 1`,
      [id],
      conn,
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT l.*, c.name AS conversationName, c.slug AS conversationSlug, c.type AS conversationType
       FROM \`TaskChatLink\` l
       INNER JOIN \`ChatConversation\` c ON c.id = l.conversationId
       WHERE l.taskId = ?
       ORDER BY l.createdAt DESC`,
      [taskId],
      conn,
    );
    return rows.map(mapRow);
  },
};
