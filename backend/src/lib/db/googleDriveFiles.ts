import type { RowDataPacket } from "mysql2";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import type { Queryable } from "@/lib/db/connection.js";

export type GoogleDriveFileRow = {
  id: string;
  projectId: string | null;
  taskId: string | null;
  messageId: string | null;
  googleFileId: string;
  parentFolderId: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  webViewLink: string;
  downloadLink: string | null;
  thumbnailLink: string | null;
  uploadedBy: string;
  isFolder: boolean;
  isFavorite: boolean;
  createdAt: Date;
  fullName?: string | null;
};

function mapRow(row: RowDataPacket): GoogleDriveFileRow {
  return {
    id: String(row.id),
    projectId: row.projectId ? String(row.projectId) : null,
    taskId: row.taskId ? String(row.taskId) : null,
    messageId: row.messageId ? String(row.messageId) : null,
    googleFileId: String(row.googleFileId),
    parentFolderId: row.parentFolderId ? String(row.parentFolderId) : null,
    fileName: String(row.fileName),
    mimeType: String(row.mimeType),
    fileSize: Number(row.fileSize),
    webViewLink: String(row.webViewLink),
    downloadLink: row.downloadLink ? String(row.downloadLink) : null,
    thumbnailLink: row.thumbnailLink ? String(row.thumbnailLink) : null,
    uploadedBy: String(row.uploadedBy),
    isFolder: Boolean(row.isFolder),
    isFavorite: Boolean(row.isFavorite),
    createdAt: new Date(row.createdAt),
    fullName: row.fullName ? String(row.fullName) : null,
  };
}

export const googleDriveFiles = {
  async findById(id: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       WHERE g.id = ? LIMIT 1`,
      [id],
      conn,
    );
    return row ? mapRow(row) : null;
  },

  async findByGoogleFileId(googleFileId: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       WHERE g.googleFileId = ? LIMIT 1`,
      [googleFileId],
      conn,
    );
    return row ? mapRow(row) : null;
  },

  async findByProjectId(projectId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       WHERE g.projectId = ? AND g.messageId IS NULL
       ORDER BY g.isFolder DESC, g.createdAt DESC`,
      [projectId],
      conn,
    );
    return rows.map(mapRow);
  },

  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       WHERE g.taskId = ? AND g.messageId IS NULL
       ORDER BY g.createdAt DESC`,
      [taskId],
      conn,
    );
    return rows.map(mapRow);
  },

  async findByMessageId(messageId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       WHERE g.messageId = ?
       ORDER BY g.createdAt ASC`,
      [messageId],
      conn,
    );
    return rows.map(mapRow);
  },

  async searchVisible(userId: string, isAdmin: boolean, q: string, limit = 10, conn?: Queryable) {
    const like = `%${q}%`;
    const rows = await query<RowDataPacket>(
      `SELECT g.*, u.fullName FROM \`GoogleDriveFile\` g
       LEFT JOIN \`User\` u ON u.id = g.uploadedBy
       LEFT JOIN \`Project\` p ON p.id = g.projectId
       LEFT JOIN \`Task\` t ON t.id = g.taskId
       WHERE g.isFolder = false AND g.fileName LIKE ?
         AND (
           ? = 1
           OR g.uploadedBy = ?
           OR EXISTS (
             SELECT 1 FROM \`ProjectMember\` pm
             INNER JOIN \`Employee\` e ON e.id = pm.employeeId
             WHERE pm.projectId = g.projectId AND e.userId = ?
           )
           OR EXISTS (
             SELECT 1 FROM \`TaskCollaborator\` tc WHERE tc.taskId = g.taskId AND tc.userId = ?
           )
           OR t.assigneeId = ?
           OR t.createdById = ?
         )
       ORDER BY g.createdAt DESC
       LIMIT ?`,
      [like, isAdmin ? 1 : 0, userId, userId, userId, userId, userId, limit],
      conn,
    );
    return rows.map(mapRow);
  },

  async create(
    args: {
      projectId?: string | null;
      taskId?: string | null;
      messageId?: string | null;
      googleFileId: string;
      parentFolderId?: string | null;
      fileName: string;
      mimeType: string;
      fileSize: number;
      webViewLink: string;
      downloadLink?: string | null;
      thumbnailLink?: string | null;
      uploadedBy: string;
      isFolder?: boolean;
    },
    conn?: Queryable,
  ) {
    const id = createId();
    await execute(
      `INSERT INTO \`GoogleDriveFile\`
        (id, projectId, taskId, messageId, googleFileId, parentFolderId, fileName, mimeType, fileSize,
         webViewLink, downloadLink, thumbnailLink, uploadedBy, isFolder, isFavorite, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, false, ?)`,
      [
        id,
        args.projectId ?? null,
        args.taskId ?? null,
        args.messageId ?? null,
        args.googleFileId,
        args.parentFolderId ?? null,
        args.fileName,
        args.mimeType,
        args.fileSize,
        args.webViewLink,
        args.downloadLink ?? null,
        args.thumbnailLink ?? null,
        args.uploadedBy,
        args.isFolder ? 1 : 0,
        new Date(),
      ],
      conn,
    );
    return this.findById(id, conn);
  },

  async updateName(id: string, fileName: string, conn?: Queryable) {
    await execute(`UPDATE \`GoogleDriveFile\` SET fileName = ? WHERE id = ?`, [fileName, id], conn);
    return this.findById(id, conn);
  },

  async updateParent(id: string, parentFolderId: string, conn?: Queryable) {
    await execute(`UPDATE \`GoogleDriveFile\` SET parentFolderId = ? WHERE id = ?`, [parentFolderId, id], conn);
    return this.findById(id, conn);
  },

  async toggleFavorite(id: string, conn?: Queryable) {
    await execute(`UPDATE \`GoogleDriveFile\` SET isFavorite = NOT isFavorite WHERE id = ?`, [id], conn);
    return this.findById(id, conn);
  },

  async deleteById(id: string, conn?: Queryable) {
    await execute(`DELETE FROM \`GoogleDriveFile\` WHERE id = ?`, [id], conn);
  },
};
