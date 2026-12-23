import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapLeaveRequest } from "@/lib/db/rows.js";

export const leaves = {
  async findMany(args?: { where?: { userId?: string; status?: string } }, conn?: Queryable) {
    let sql = `
      SELECT lr.*, u.fullName AS userFullName, u.email AS userEmail
      FROM \`LeaveRequest\` lr
      INNER JOIN \`User\` u ON u.id = lr.userId
    `;
    const params: unknown[] = [];
    const clauses: string[] = [];
    if (args?.where?.userId) {
      clauses.push("lr.userId = ?");
      params.push(args.where.userId);
    }
    if (args?.where?.status) {
      clauses.push("lr.status = ?");
      params.push(args.where.status);
    }
    if (clauses.length) sql += ` WHERE ${clauses.join(" AND ")}`;
    sql += " ORDER BY lr.createdAt DESC";
    const rows = await query<RowDataPacket>(sql, params, conn);
    return rows.map(mapLeaveRequest);
  },

  async findUnique(args: { where: { id: string } }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `
      SELECT lr.*, u.fullName AS userFullName, u.email AS userEmail
      FROM \`LeaveRequest\` lr
      INNER JOIN \`User\` u ON u.id = lr.userId
      WHERE lr.id = ?
      LIMIT 1
    `,
      [args.where.id],
      conn,
    );
    return row ? mapLeaveRequest(row) : null;
  },

  async create(
    args: { data: { userId: string; fromDate: string; toDate: string; reason: string } },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`LeaveRequest\` (id, userId, fromDate, toDate, reason, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
      [id, args.data.userId, args.data.fromDate, args.data.toDate, args.data.reason, now, now],
      conn,
    );
    return (await this.findUnique({ where: { id } }, conn))!;
  },

  async update(
    args: {
      where: { id: string };
      data: Partial<{
        status: string;
        reviewedById: string | null;
        reviewedAt: Date | null;
      }>;
    },
    conn?: Queryable,
  ) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    sets.push("`updatedAt` = ?");
    params.push(new Date());
    params.push(args.where.id);
    await execute(`UPDATE \`LeaveRequest\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    return (await this.findUnique({ where: { id: args.where.id } }, conn))!;
  },
};
