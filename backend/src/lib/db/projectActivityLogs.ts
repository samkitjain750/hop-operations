import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export const projectActivityLogs = {
  async create(
    args: { projectId: string; userId: string; action: string; metadata?: Record<string, unknown> | null },
    conn?: Queryable,
  ) {
    const id = createId();
    await execute(
      `INSERT INTO \`ProjectActivityLog\` (id, projectId, userId, action, metadata, createdAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, args.projectId, args.userId, args.action, args.metadata ? JSON.stringify(args.metadata) : null, new Date()],
      conn,
    );
    return id;
  },

  async findByProjectId(projectId: string, limit = 50, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT a.*, u.fullName, u.avatarPath FROM \`ProjectActivityLog\` a
       LEFT JOIN \`User\` u ON u.id = a.userId
       WHERE a.projectId = ? ORDER BY a.createdAt DESC LIMIT ?`,
      [projectId, limit],
      conn,
    );
    return rows.map((row) => ({
      id: String(row.id),
      projectId: String(row.projectId),
      userId: row.userId != null ? String(row.userId) : null,
      action: String(row.action),
      metadata: row.metadata ? (typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata) : null,
      createdAt: new Date(row.createdAt),
      fullName: row.fullName ? String(row.fullName) : null,
    }));
  },
};
