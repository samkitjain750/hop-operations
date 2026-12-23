import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";

export const projectComments = {
  async findByProjectId(projectId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT c.*, u.fullName, u.avatarPath FROM \`ProjectComment\` c
       INNER JOIN \`User\` u ON u.id = c.userId
       WHERE c.projectId = ? ORDER BY c.isPinned DESC, c.createdAt ASC`,
      [projectId],
      conn,
    );
    return rows.map((row) => ({
      id: String(row.id),
      projectId: String(row.projectId),
      userId: String(row.userId),
      parentId: row.parentId != null ? String(row.parentId) : null,
      body: String(row.body),
      isPinned: Boolean(row.isPinned),
      createdAt: new Date(row.createdAt),
      fullName: row.fullName ? String(row.fullName) : undefined,
      avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
      reactions: [] as Array<{ emoji: string; userId: string }>,
    }));
  },

  async create(args: { projectId: string; userId: string; body: string; parentId?: string | null }, conn?: Queryable) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`ProjectComment\` (id, projectId, userId, parentId, body, isPinned, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, false, ?, ?)`,
      [id, args.projectId, args.userId, args.parentId ?? null, args.body, now, now],
      conn,
    );
    const row = await queryOne<RowDataPacket>(
      `SELECT c.*, u.fullName, u.avatarPath FROM \`ProjectComment\` c
       INNER JOIN \`User\` u ON u.id = c.userId WHERE c.id = ?`,
      [id],
      conn,
    );
    return {
      id,
      projectId: args.projectId,
      userId: args.userId,
      parentId: args.parentId ?? null,
      body: args.body,
      isPinned: false,
      createdAt: now,
      fullName: row?.fullName ? String(row.fullName) : undefined,
      avatarPath: row?.avatarPath != null ? String(row.avatarPath) : null,
      reactions: [],
    };
  },
};
