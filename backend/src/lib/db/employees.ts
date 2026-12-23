import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapEmployee } from "@/lib/db/rows.js";

export const employees = {
  async findMany(args?: { include?: { user?: boolean }; orderBy?: { createdAt?: "desc" }; where?: { userId?: { in?: string[] } } }, conn?: Queryable) {
    let sql = "SELECT e.* FROM `Employee` e";
    const params: unknown[] = [];
    if (args?.where?.userId?.in?.length) {
      sql += ` WHERE e.userId IN (${args.where.userId.in.map(() => "?").join(",")})`;
      params.push(...args.where.userId.in);
    }
    if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY e.createdAt DESC";
    const rows = await query<RowDataPacket>(sql, params, conn);
    if (!args?.include?.user) return rows.map((r) => mapEmployee(r));
    const result = [];
    for (const row of rows) {
      const user = await queryOne<RowDataPacket>("SELECT * FROM `User` WHERE id = ?", [row.userId], conn);
      result.push(mapEmployee(row, user ?? undefined));
    }
    return result;
  },

  async findUnique(args: { where: { userId: string } }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Employee` WHERE userId = ? LIMIT 1", [args.where.userId], conn);
    return row ? mapEmployee(row) : null;
  },

  async create(args: { data: { userId: string; phone?: string; department?: string; designation?: string; joiningDate: Date } }, conn?: Queryable) {
    const id = createId();
    const now = new Date();
    await execute(
      "INSERT INTO `Employee` (id, userId, phone, department, designation, joiningDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [
        id,
        args.data.userId,
        args.data.phone ?? null,
        args.data.department ?? null,
        args.data.designation ?? null,
        args.data.joiningDate,
        now,
        now,
      ],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Employee` WHERE id = ?", [id], conn);
    return mapEmployee(row!);
  },

  async update(args: { where: { userId: string }; data: Record<string, unknown> }, conn?: Queryable) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.userId);
    await execute(`UPDATE \`Employee\` SET ${sets.join(", ")} WHERE userId = ?`, params, conn);
    return employees.findUnique({ where: { userId: args.where.userId } }, conn);
  },

  async count(conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT COUNT(*) AS c FROM `Employee`", [], conn);
    return Number(row?.c ?? 0);
  },
};
