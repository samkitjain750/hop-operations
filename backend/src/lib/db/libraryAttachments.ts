import type { RowDataPacket } from "mysql2";
import { createId, execute, query, queryOne, type Queryable } from "@/lib/db/connection.js";

export type LibraryAttachmentRow = {
  id: string;
  userId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  fullName?: string | null;
};

function mapRow(row: RowDataPacket): LibraryAttachmentRow {
  return {
    id: String(row.id),
    userId: String(row.userId),
    fileName: String(row.fileName),
    originalName: String(row.originalName),
    mimeType: String(row.mimeType),
    sizeBytes: Number(row.sizeBytes),
    createdAt: new Date(row.createdAt),
    fullName: row.fullName != null ? String(row.fullName) : null,
  };
}

export const libraryAttachments = {
  async listVisible(userId: string, isAdmin: boolean, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      isAdmin
        ? `SELECT a.*, u.fullName FROM \`LibraryAttachment\` a
           LEFT JOIN \`User\` u ON u.id = a.userId
           ORDER BY a.createdAt DESC`
        : `SELECT a.*, u.fullName FROM \`LibraryAttachment\` a
           LEFT JOIN \`User\` u ON u.id = a.userId
           WHERE a.userId = ?
           ORDER BY a.createdAt DESC`,
      isAdmin ? [] : [userId],
      conn,
    );
    return rows.map(mapRow);
  },

  async findByFileName(fileName: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT a.*, u.fullName FROM \`LibraryAttachment\` a
       LEFT JOIN \`User\` u ON u.id = a.userId
       WHERE a.fileName = ? LIMIT 1`,
      [fileName],
      conn,
    );
    return row ? mapRow(row) : null;
  },

  async create(
    args: {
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
      `INSERT INTO \`LibraryAttachment\` (id, userId, fileName, originalName, mimeType, sizeBytes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, args.userId, args.fileName, args.originalName, args.mimeType, args.sizeBytes, new Date()],
      conn,
    );
    return this.findByFileName(args.fileName, conn);
  },
};
