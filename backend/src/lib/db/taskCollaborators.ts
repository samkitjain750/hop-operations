import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export type CollaboratorRole = "OWNER" | "CONTRIBUTOR" | "WATCHER";

export type TaskCollaboratorRow = {
  id: string;
  taskId: string;
  userId: string;
  role: CollaboratorRole;
  sortOrder: number;
  fullName?: string;
  email?: string;
  avatarPath?: string | null;
};

function mapRow(row: RowDataPacket): TaskCollaboratorRow {
  return {
    id: String(row.id),
    taskId: String(row.taskId),
    userId: String(row.userId),
    role: row.role as CollaboratorRole,
    sortOrder: Number(row.sortOrder ?? 0),
    fullName: row.fullName != null ? String(row.fullName) : undefined,
    email: row.email != null ? String(row.email) : undefined,
    avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
  };
}

export const taskCollaborators = {
  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT tc.*, u.fullName, u.email, u.avatarPath
       FROM \`TaskCollaborator\` tc
       INNER JOIN \`User\` u ON u.id = tc.userId
       WHERE tc.taskId = ?
       ORDER BY tc.sortOrder ASC, tc.createdAt ASC`,
      [taskId],
      conn,
    );
    return rows.map(mapRow);
  },

  async isMember(taskId: string, userId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT 1 FROM \`TaskCollaborator\` WHERE taskId = ? AND userId = ? LIMIT 1`,
      [taskId, userId],
      conn,
    );
    return rows.length > 0;
  },

  async replaceForTask(
    taskId: string,
    members: Array<{ userId: string; role: CollaboratorRole; sortOrder: number }>,
    conn?: Queryable,
  ) {
    await execute("DELETE FROM `TaskCollaborator` WHERE taskId = ?", [taskId], conn);
    for (const member of members) {
      await execute(
        `INSERT INTO \`TaskCollaborator\` (id, taskId, userId, role, sortOrder, createdAt)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [createId(), taskId, member.userId, member.role, member.sortOrder, new Date()],
        conn,
      );
    }
  },

  async upsertWatcher(taskId: string, userId: string, conn?: Queryable) {
    const existing = await query<RowDataPacket>(
      `SELECT id, role FROM \`TaskCollaborator\` WHERE taskId = ? AND userId = ? LIMIT 1`,
      [taskId, userId],
      conn,
    );
    if (existing.length) return;
    await execute(
      `INSERT INTO \`TaskCollaborator\` (id, taskId, userId, role, sortOrder, createdAt)
       VALUES (?, ?, ?, 'WATCHER', 999, ?)`,
      [createId(), taskId, userId, new Date()],
      conn,
    );
  },
};
