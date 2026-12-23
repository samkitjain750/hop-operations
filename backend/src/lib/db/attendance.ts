import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapAttendance } from "@/lib/db/rows.js";

function buildAttendanceWhere(where: Record<string, unknown>, params: unknown[], alias = "a"): string {
  const clauses: string[] = [];
  if (where.employeeId) {
    clauses.push(`${alias}.employeeId = ?`);
    params.push(where.employeeId);
  }
  if (where.employee && typeof where.employee === "object") {
    const e = where.employee as { userId?: string };
    if (e.userId) {
      clauses.push(`EXISTS (SELECT 1 FROM \`Employee\` e WHERE e.id = ${alias}.employeeId AND e.userId = ?)`);
      params.push(e.userId);
    }
  }
  if (where.checkInAt && typeof where.checkInAt === "object") {
    const c = where.checkInAt as { gte?: Date; lt?: Date };
    if (c.gte) {
      clauses.push(`${alias}.checkInAt >= ?`);
      params.push(c.gte);
    }
    if (c.lt) {
      clauses.push(`${alias}.checkInAt < ?`);
      params.push(c.lt);
    }
  }
  if (where.checkOutAt === null) {
    clauses.push(`${alias}.checkOutAt IS NULL`);
  } else if (where.checkOutAt && typeof where.checkOutAt === "object" && "not" in (where.checkOutAt as object)) {
    clauses.push(`${alias}.checkOutAt IS NOT NULL`);
  }
  if (where.status) {
    if (typeof where.status === "string") {
      clauses.push(`${alias}.status = ?`);
      params.push(where.status);
    } else if (typeof where.status === "object" && "in" in (where.status as object)) {
      const statuses = (where.status as { in: string[] }).in;
      clauses.push(`${alias}.status IN (${statuses.map(() => "?").join(",")})`);
      params.push(...statuses);
    }
  }
  if (where.OR && Array.isArray(where.OR)) {
    const orParts = (where.OR as Record<string, unknown>[]).map((part) => {
      if (part.employee && typeof part.employee === "object") {
        const emp = part.employee as { user: { fullName?: { contains: string }; email?: { contains: string } } };
        if (emp.user?.fullName?.contains) {
          params.push(`%${emp.user.fullName.contains}%`);
          return "EXISTS (SELECT 1 FROM `Employee` e JOIN `User` u ON u.id = e.userId WHERE e.id = a.employeeId AND u.fullName LIKE ?)";
        }
        if (emp.user?.email?.contains) {
          params.push(`%${emp.user.email.contains}%`);
          return "EXISTS (SELECT 1 FROM `Employee` e JOIN `User` u ON u.id = e.userId WHERE e.id = a.employeeId AND u.email LIKE ?)";
        }
      }
      if (part.location && typeof part.location === "object" && "contains" in (part.location as object)) {
        params.push(`%${(part.location as { contains: string }).contains}%`);
        return `${alias}.location LIKE ?`;
      }
      return "1=1";
    });
    clauses.push(`(${orParts.join(" OR ")})`);
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

async function withEmployeeUser(rows: RowDataPacket[], conn?: Queryable) {
  return Promise.all(
    rows.map(async (row) => {
      const employee = await queryOne<RowDataPacket>("SELECT * FROM `Employee` WHERE id = ?", [row.employeeId], conn);
      const user = employee
        ? await queryOne<RowDataPacket>("SELECT id, fullName, email FROM `User` WHERE id = ?", [employee.userId], conn)
        : null;
      return mapAttendance(row, employee ?? undefined, user ?? undefined);
    }),
  );
}

export const attendance = {
  async findMany(
    args?: {
      where?: Record<string, unknown>;
      include?: { employee?: { include?: { user?: { select?: Record<string, boolean> } } } };
      orderBy?: { checkInAt?: "asc" | "desc" };
      take?: number;
    },
    conn?: Queryable,
  ) {
    const params: unknown[] = [];
    let sql = "SELECT a.* FROM `Attendance` a";
    if (args?.where) sql += ` ${buildAttendanceWhere(args.where, params)}`;
    if (args?.orderBy?.checkInAt === "asc") sql += " ORDER BY a.checkInAt ASC";
    else if (args?.orderBy?.checkInAt === "desc") sql += " ORDER BY a.checkInAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    if (args?.include?.employee) return withEmployeeUser(rows, conn);
    return rows.map((row) => mapAttendance(row));
  },

  async findFirst(args: { where: Record<string, unknown>; orderBy?: { checkInAt?: "desc" } }, conn?: Queryable) {
    const params: unknown[] = [];
    let sql = "SELECT a.* FROM `Attendance` a";
    sql += ` ${buildAttendanceWhere(args.where, params)}`;
    if (args.orderBy?.checkInAt === "desc") sql += " ORDER BY a.checkInAt DESC";
    sql += " LIMIT 1";
    const row = await queryOne<RowDataPacket>(sql, params, conn);
    return row ? mapAttendance(row) : null;
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    await execute(
      `INSERT INTO \`Attendance\` (id, employeeId, checkInAt, status, location, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, d.employeeId, d.checkInAt, d.status ?? "PRESENT", d.location ?? null, d.notes ?? null],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Attendance` WHERE id = ?", [id], conn);
    return mapAttendance(row!);
  },

  async update(args: { where: { id: string }; data: Record<string, unknown> }, conn?: Queryable) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`Attendance\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Attendance` WHERE id = ?", [args.where.id], conn);
    return mapAttendance(row!);
  },

  async count(args?: { where?: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const where = args?.where ? buildAttendanceWhere(args.where, params) : "";
    const row = await queryOne<RowDataPacket>(`SELECT COUNT(*) AS c FROM \`Attendance\` a ${where}`, params, conn);
    return Number(row?.c ?? 0);
  },

  async aggregate(args: { _sum: { totalMinutes: boolean }; where?: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const where = args.where ? buildAttendanceWhere(args.where, params) : "";
    const row = await queryOne<RowDataPacket>(
      `SELECT COALESCE(SUM(a.totalMinutes), 0) AS totalMinutes FROM \`Attendance\` a ${where}`,
      params,
      conn,
    );
    return { _sum: { totalMinutes: Number(row?.totalMinutes ?? 0) } };
  },
};
