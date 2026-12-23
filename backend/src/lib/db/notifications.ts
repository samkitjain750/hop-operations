import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapNotification } from "@/lib/db/rows.js";

function buildWhere(where: Record<string, unknown>, params: unknown[]): string {
  const clauses: string[] = [];
  if (where.userId) {
    clauses.push("userId = ?");
    params.push(where.userId);
  }
  if (where.isRead === false) {
    clauses.push("isRead = false");
  }
  if (where.OR && Array.isArray(where.OR)) {
    const orParts = (where.OR as Record<string, unknown>[]).map((part) => {
      if (part.title && typeof part.title === "object" && "contains" in (part.title as object)) {
        params.push(`%${(part.title as { contains: string }).contains}%`);
        return "title LIKE ?";
      }
      if (part.message && typeof part.message === "object" && "contains" in (part.message as object)) {
        params.push(`%${(part.message as { contains: string }).contains}%`);
        return "message LIKE ?";
      }
      return "1=1";
    });
    clauses.push(`(${orParts.join(" OR ")})`);
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

export const notifications = {
  async findMany(args?: { where?: Record<string, unknown>; orderBy?: { createdAt?: "desc" }; take?: number }, conn?: Queryable) {
    const params: unknown[] = [];
    let sql = "SELECT * FROM `Notification`";
    if (args?.where) sql += ` ${buildWhere(args.where, params)}`;
    if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY createdAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    return rows.map(mapNotification);
  },

  async findUnique(args: { where: { id: string }; select?: { id?: boolean; userId?: boolean } }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Notification` WHERE id = ? LIMIT 1", [args.where.id], conn);
    if (!row) return null;
    if (args.select) {
      const picked: Record<string, unknown> = {};
      for (const key of Object.keys(args.select)) {
        if (args.select[key as keyof typeof args.select]) picked[key] = row[key];
      }
      return picked;
    }
    return mapNotification(row);
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    await execute(
      "INSERT INTO `Notification` (id, userId, taskId, title, message, type) VALUES (?, ?, ?, ?, ?, ?)",
      [id, d.userId, d.taskId ?? null, d.title, d.message, d.type ?? "INFO"],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Notification` WHERE id = ?", [id], conn);
    return mapNotification(row!);
  },

  async createMany(args: { data: Record<string, unknown>[] }, conn?: Queryable) {
    for (const d of args.data) {
      await notifications.create({ data: d }, conn);
    }
    return { count: args.data.length };
  },

  async update(args: { where: { id: string }; data: Record<string, unknown> }, conn?: Queryable) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`Notification\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Notification` WHERE id = ?", [args.where.id], conn);
    return mapNotification(row!);
  },

  async updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const sets = Object.entries(args.data).map(([k, v]) => {
      params.push(v);
      return `\`${k}\` = ?`;
    });
    const whereSql = buildWhere(args.where, params);
    const result = await execute(`UPDATE \`Notification\` SET ${sets.join(", ")} ${whereSql}`, params, conn);
    return { count: result.affectedRows };
  },

  async delete(args: { where: { id: string } }, conn?: Queryable) {
    await execute("DELETE FROM `Notification` WHERE id = ?", [args.where.id], conn);
  },

  async count(args?: { where?: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const where = args?.where ? buildWhere(args.where, params) : "";
    const row = await queryOne<RowDataPacket>(`SELECT COUNT(*) AS c FROM \`Notification\` ${where}`, params, conn);
    return Number(row?.c ?? 0);
  },
};
