import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapFinance } from "@/lib/db/rows.js";

export const finance = {
  async findMany(args?: { orderBy?: { happenedAt?: "desc" } }, conn?: Queryable) {
    let sql = "SELECT * FROM `Finance`";
    if (args?.orderBy?.happenedAt === "desc") sql += " ORDER BY happenedAt DESC";
    const rows = await query<RowDataPacket>(sql, [], conn);
    return rows.map(mapFinance);
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    await execute(
      "INSERT INTO `Finance` (id, type, category, amount, note, happenedAt, createdById) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [id, d.type, d.category, d.amount, d.note ?? null, d.happenedAt, d.createdById],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Finance` WHERE id = ?", [id], conn);
    return mapFinance(row!);
  },

  async update(args: { where: { id: string }; data: Record<string, unknown> }, conn?: Queryable) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`Finance\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Finance` WHERE id = ?", [args.where.id], conn);
    return mapFinance(row!);
  },
};
