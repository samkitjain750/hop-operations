import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";

export type TaskCommentRow = {
  id: string;
  taskId: string;
  userId: string;
  parentId: string | null;
  body: string;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  fullName?: string;
  avatarPath?: string | null;
  reactions: Array<{ emoji: string; userId: string; fullName?: string }>;
};

export const taskComments = {
  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT c.*, u.fullName, u.avatarPath
       FROM \`TaskComment\` c
       INNER JOIN \`User\` u ON u.id = c.userId
       WHERE c.taskId = ?
       ORDER BY c.isPinned DESC, c.createdAt ASC`,
      [taskId],
      conn,
    );
    const reactions = await query<RowDataPacket>(
      `SELECT r.commentId, r.emoji, r.userId, u.fullName
       FROM \`TaskCommentReaction\` r
       INNER JOIN \`User\` u ON u.id = r.userId
       WHERE r.commentId IN (SELECT id FROM \`TaskComment\` WHERE taskId = ?)`,
      [taskId],
      conn,
    );
    const reactionMap = new Map<string, TaskCommentRow["reactions"]>();
    for (const r of reactions) {
      const list = reactionMap.get(String(r.commentId)) ?? [];
      list.push({ emoji: String(r.emoji), userId: String(r.userId), fullName: r.fullName ? String(r.fullName) : undefined });
      reactionMap.set(String(r.commentId), list);
    }
    return rows.map((row) => ({
      id: String(row.id),
      taskId: String(row.taskId),
      userId: String(row.userId),
      parentId: row.parentId != null ? String(row.parentId) : null,
      body: String(row.body),
      isPinned: Boolean(row.isPinned),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
      fullName: row.fullName ? String(row.fullName) : undefined,
      avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
      reactions: reactionMap.get(String(row.id)) ?? [],
    }));
  },

  async create(
    args: { taskId: string; userId: string; body: string; parentId?: string | null },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`TaskComment\` (id, taskId, userId, parentId, body, isPinned, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, false, ?, ?)`,
      [id, args.taskId, args.userId, args.parentId ?? null, args.body, now, now],
      conn,
    );
    const row = await queryOne<RowDataPacket>(
      `SELECT c.*, u.fullName, u.avatarPath FROM \`TaskComment\` c
       INNER JOIN \`User\` u ON u.id = c.userId WHERE c.id = ?`,
      [id],
      conn,
    );
    return {
      id,
      taskId: args.taskId,
      userId: args.userId,
      parentId: args.parentId ?? null,
      body: args.body,
      isPinned: false,
      createdAt: now,
      updatedAt: now,
      fullName: row?.fullName ? String(row.fullName) : undefined,
      avatarPath: row?.avatarPath != null ? String(row.avatarPath) : null,
      reactions: [] as TaskCommentRow["reactions"],
    };
  },

  async setPinned(commentId: string, isPinned: boolean, conn?: Queryable) {
    await execute("UPDATE `TaskComment` SET isPinned = ?, updatedAt = ? WHERE id = ?", [isPinned, new Date(), commentId], conn);
  },

  async toggleReaction(commentId: string, userId: string, emoji: string, conn?: Queryable) {
    const existing = await queryOne<RowDataPacket>(
      `SELECT id FROM \`TaskCommentReaction\` WHERE commentId = ? AND userId = ? AND emoji = ? LIMIT 1`,
      [commentId, userId, emoji],
      conn,
    );
    if (existing) {
      await execute("DELETE FROM `TaskCommentReaction` WHERE id = ?", [existing.id], conn);
      return { added: false };
    }
    await execute(
      `INSERT INTO \`TaskCommentReaction\` (id, commentId, userId, emoji, createdAt) VALUES (?, ?, ?, ?, ?)`,
      [createId(), commentId, userId, emoji, new Date()],
      conn,
    );
    return { added: true };
  },
};
