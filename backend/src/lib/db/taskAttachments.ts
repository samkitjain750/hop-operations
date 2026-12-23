import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export const taskAttachments = {
  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT a.*, u.fullName FROM \`TaskAttachment\` a
       LEFT JOIN \`User\` u ON u.id = a.userId
       WHERE a.taskId = ? ORDER BY a.createdAt DESC`,
      [taskId],
      conn,
    );
    return rows.map((row) => ({
      id: String(row.id),
      taskId: String(row.taskId),
      userId: String(row.userId),
      fileName: String(row.fileName),
      originalName: String(row.originalName),
      mimeType: String(row.mimeType),
      sizeBytes: Number(row.sizeBytes),
      url: `/api/tasks/attachments/${row.fileName}`,
      createdAt: new Date(row.createdAt),
      fullName: row.fullName ? String(row.fullName) : null,
      isDrive: false,
    }));
  },

  async findById(id: string, conn?: Queryable) {
    const row = await query<RowDataPacket>(
      `SELECT a.*, u.fullName FROM \`TaskAttachment\` a
       LEFT JOIN \`User\` u ON u.id = a.userId
       WHERE a.id = ? LIMIT 1`,
      [id],
      conn,
    ).then((rows) => rows[0]);
    if (!row) return null;
    return {
      id: String(row.id),
      taskId: String(row.taskId),
      userId: String(row.userId),
      fileName: String(row.fileName),
      originalName: String(row.originalName),
      mimeType: String(row.mimeType),
      sizeBytes: Number(row.sizeBytes),
      url: `/api/tasks/attachments/${row.fileName}`,
      createdAt: new Date(row.createdAt),
      fullName: row.fullName ? String(row.fullName) : null,
      isDrive: false,
    };
  },

  async deleteById(id: string, conn?: Queryable) {
    await execute(`DELETE FROM \`TaskAttachment\` WHERE id = ?`, [id], conn);
  },

  async create(
    args: {
      taskId: string;
      userId: string;
      fileName: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
    },
    conn?: Queryable,
  ) {
    const id = createId();
    await execute(
      `INSERT INTO \`TaskAttachment\` (id, taskId, userId, fileName, originalName, mimeType, sizeBytes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, args.taskId, args.userId, args.fileName, args.originalName, args.mimeType, args.sizeBytes, new Date()],
      conn,
    );
    return { id, ...args, url: `/api/tasks/attachments/${args.fileName}`, createdAt: new Date() };
  },
};
