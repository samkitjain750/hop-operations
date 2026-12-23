import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export const projectAttachments = {
  async findByProjectId(projectId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT * FROM \`ProjectAttachment\` WHERE projectId = ? ORDER BY createdAt DESC`,
      [projectId],
      conn,
    );
    return rows.map((row) => ({
      id: String(row.id),
      projectId: String(row.projectId),
      userId: String(row.userId),
      fileName: String(row.fileName),
      originalName: String(row.originalName),
      mimeType: String(row.mimeType),
      sizeBytes: Number(row.sizeBytes),
      url: `/api/projects/attachments/${row.fileName}`,
      createdAt: new Date(row.createdAt),
      isDrive: false,
    }));
  },

  async findById(id: string, conn?: Queryable) {
    const row = await query<RowDataPacket>(
      `SELECT * FROM \`ProjectAttachment\` WHERE id = ? LIMIT 1`,
      [id],
      conn,
    ).then((rows) => rows[0]);
    if (!row) return null;
    return {
      id: String(row.id),
      projectId: String(row.projectId),
      userId: String(row.userId),
      fileName: String(row.fileName),
      originalName: String(row.originalName),
      mimeType: String(row.mimeType),
      sizeBytes: Number(row.sizeBytes),
      url: `/api/projects/attachments/${row.fileName}`,
      createdAt: new Date(row.createdAt),
      isDrive: false,
    };
  },

  async deleteById(id: string, conn?: Queryable) {
    await execute(`DELETE FROM \`ProjectAttachment\` WHERE id = ?`, [id], conn);
  },

  async create(
    args: {
      projectId: string;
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
      `INSERT INTO \`ProjectAttachment\` (id, projectId, userId, fileName, originalName, mimeType, sizeBytes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, args.projectId, args.userId, args.fileName, args.originalName, args.mimeType, args.sizeBytes, new Date()],
      conn,
    );
    return { id, ...args, url: `/api/projects/attachments/${args.fileName}`, createdAt: new Date() };
  },
};
