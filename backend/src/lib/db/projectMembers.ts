import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export type ProjectMemberRole = "OWNER" | "ADMIN" | "CONTRIBUTOR" | "VIEWER";

export type ProjectMemberRow = {
  id: string;
  projectId: string;
  userId: string;
  employeeId: string;
  role: ProjectMemberRole;
  sortOrder: number;
  fullName?: string;
  avatarPath?: string | null;
};

function mapRow(row: RowDataPacket): ProjectMemberRow {
  return {
    id: String(row.id),
    projectId: String(row.projectId),
    userId: String(row.userId ?? row.emp_userId),
    employeeId: String(row.employeeId),
    role: row.role as ProjectMemberRole,
    sortOrder: Number(row.sortOrder ?? 0),
    fullName: row.fullName != null ? String(row.fullName) : undefined,
    avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
  };
}

export const projectMembers = {
  async findByProjectId(projectId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT pm.*, e.userId AS emp_userId, u.fullName, u.avatarPath
       FROM \`ProjectMember\` pm
       JOIN \`Employee\` e ON e.id = pm.employeeId
       JOIN \`User\` u ON u.id = e.userId
       WHERE pm.projectId = ?
       ORDER BY pm.sortOrder ASC, pm.createdAt ASC`,
      [projectId],
      conn,
    );
    return rows.map(mapRow);
  },

  async replaceForProject(
    projectId: string,
    members: Array<{ userId: string; role: ProjectMemberRole; sortOrder: number }>,
    conn?: Queryable,
  ) {
    await execute("DELETE FROM `ProjectMember` WHERE projectId = ?", [projectId], conn);
    const now = new Date();
    for (const member of members) {
      const empRows = await query<RowDataPacket>(
        "SELECT id FROM `Employee` WHERE userId = ? LIMIT 1",
        [member.userId],
        conn,
      );
      if (!empRows.length) continue;
      await execute(
        `INSERT INTO \`ProjectMember\` (id, projectId, employeeId, role, sortOrder, createdAt)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [createId(), projectId, String(empRows[0].id), member.role, member.sortOrder, now],
        conn,
      );
    }
  },
};
