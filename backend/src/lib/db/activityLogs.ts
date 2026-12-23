import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapActivityLog } from "@/lib/db/rows.js";

function buildWhere(where: Record<string, unknown>, params: unknown[]): string {
  const clauses: string[] = [];
  if (where.userId) {
    clauses.push("al.userId = ?");
    params.push(where.userId);
  }
  if (where.entityType && where.entityType !== "ALL") {
    clauses.push("al.entityType = ?");
    params.push(where.entityType);
  }
  if (where.createdAt && typeof where.createdAt === "object") {
    const c = where.createdAt as { gte?: Date; lt?: Date };
    if (c.gte) {
      clauses.push("al.createdAt >= ?");
      params.push(c.gte);
    }
    if (c.lt) {
      clauses.push("al.createdAt < ?");
      params.push(c.lt);
    }
  }
  if (where.OR && Array.isArray(where.OR)) {
    const orParts = (where.OR as Record<string, unknown>[]).map((part) => {
      if (part.action && typeof part.action === "object" && "contains" in (part.action as object)) {
        params.push(`%${(part.action as { contains: string }).contains}%`);
        return "al.action LIKE ?";
      }
      if (part.entityType && typeof part.entityType === "object" && "contains" in (part.entityType as object)) {
        params.push(`%${(part.entityType as { contains: string }).contains}%`);
        return "al.entityType LIKE ?";
      }
      if (part.entityId && typeof part.entityId === "object" && "contains" in (part.entityId as object)) {
        params.push(`%${(part.entityId as { contains: string }).contains}%`);
        return "al.entityId LIKE ?";
      }
      if (part.user && typeof part.user === "object") {
        const u = part.user as { fullName: { contains: string } };
        params.push(`%${u.fullName.contains}%`);
        return "u.fullName LIKE ?";
      }
      return "1=1";
    });
    clauses.push(`(${orParts.join(" OR ")})`);
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

export const activityLogs = {
  async findMany(
    args?: {
      where?: Record<string, unknown>;
      include?: { user?: { select?: { id?: boolean; fullName?: boolean; email?: boolean } } };
      orderBy?: { createdAt?: "desc" };
      take?: number;
    },
    conn?: Queryable,
  ) {
    const params: unknown[] = [];
    const needsUserJoin = Boolean(args?.where?.OR) || Boolean(args?.include?.user);
    let sql = needsUserJoin
      ? "SELECT al.*, u.id AS u_id, u.fullName AS u_fullName, u.email AS u_email FROM `ActivityLog` al LEFT JOIN `User` u ON u.id = al.userId"
      : "SELECT al.* FROM `ActivityLog` al";
    if (args?.where) sql += ` ${buildWhere(args.where, params)}`;
    if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY al.createdAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    return rows.map((row) => {
      const user =
        args?.include?.user && row.u_id
          ? { id: String(row.u_id), fullName: String(row.u_fullName), email: String(row.u_email) }
          : null;
      return mapActivityLog(row, user as RowDataPacket | null);
    });
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    await execute(
      "INSERT INTO `ActivityLog` (id, userId, action, entityType, entityId, metadata) VALUES (?, ?, ?, ?, ?, ?)",
      [id, d.userId ?? null, d.action, d.entityType, d.entityId ?? null, d.metadata ? JSON.stringify(d.metadata) : null],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `ActivityLog` WHERE id = ?", [id], conn);
    return mapActivityLog(row!);
  },
};
