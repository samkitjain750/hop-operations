import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapUser } from "@/lib/db/rows.js";
import type { UserWithEmployee } from "@/lib/db/types.js";

type UserSelect = {
  id?: boolean;
  email?: boolean;
  fullName?: boolean;
  role?: boolean;
  isActive?: boolean;
  passwordHash?: boolean;
  avatarPath?: boolean;
};

function selectClause(select?: UserSelect) {
  if (!select) return "SELECT * FROM `User`";
  const cols = Object.entries(select)
    .filter(([, v]) => v)
    .map(([k]) => `\`${k}\``);
  return cols.length ? `SELECT ${cols.join(", ")} FROM \`User\`` : "SELECT * FROM `User`";
}

export const users = {
  async findUnique(
    args: { where: { id?: string; email?: string }; select?: UserSelect; include?: { employee?: boolean } },
    conn?: Queryable,
  ): Promise<UserWithEmployee | null> {
    const where = args.where.id ? "id = ?" : "email = ?";
    const value = args.where.id ?? args.where.email;
    const row = await queryOne<RowDataPacket>(`${selectClause(args.select)} WHERE ${where} LIMIT 1`, [value], conn);
    if (!row) return null;
    const user = mapUser(row);
    if (args.include?.employee) {
      const emp = await queryOne<RowDataPacket>("SELECT * FROM `Employee` WHERE userId = ? LIMIT 1", [user.id], conn);
      return {
        ...user,
        employee: emp
          ? {
              phone: emp.phone != null ? String(emp.phone) : null,
              department: emp.department != null ? String(emp.department) : null,
              designation: emp.designation != null ? String(emp.designation) : null,
            }
          : null,
      };
    }
    return user;
  },

  async findMany(
    args?: { select?: UserSelect; where?: Record<string, unknown>; orderBy?: { createdAt?: "desc" }; take?: number },
    conn?: Queryable,
  ) {
    let sql = selectClause(args?.select);
    const params: (string | number | boolean | Date | null)[] = [];
    if (args?.where?.id) {
      sql += " WHERE id = ?";
      params.push(String(args.where.id));
    }
    if (args?.where?.role) {
      sql += params.length ? " AND role = ?" : " WHERE role = ?";
      params.push(String(args.where.role));
    }
    if (args?.where?.OR && Array.isArray(args.where.OR)) {
      const orParts = (args.where.OR as Record<string, unknown>[]).map((part) => {
        if (part.fullName && typeof part.fullName === "object" && "contains" in (part.fullName as object)) {
          params.push(`%${String((part.fullName as { contains: string }).contains)}%`);
          return "fullName LIKE ?";
        }
        if (part.email && typeof part.email === "object" && "contains" in (part.email as object)) {
          params.push(`%${String((part.email as { contains: string }).contains)}%`);
          return "email LIKE ?";
        }
        return "1=1";
      });
      sql += params.length ? ` AND (${orParts.join(" OR ")})` : ` WHERE (${orParts.join(" OR ")})`;
    }
    if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY createdAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    return rows.map(mapUser);
  },

  async create(args: { data: { email: string; fullName: string; passwordHash: string; role?: string } }, conn?: Queryable) {
    const id = createId();
    const now = new Date();
    await execute(
      "INSERT INTO `User` (id, email, passwordHash, fullName, role, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [id, args.data.email, args.data.passwordHash, args.data.fullName, args.data.role ?? "EMPLOYEE", now, now],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `User` WHERE id = ?", [id], conn);
    return mapUser(row!);
  },

  async update(args: { where: { id: string }; data: Record<string, unknown>; select?: UserSelect }, conn?: Queryable) {
    const sets: string[] = [];
    const params: (string | number | boolean | Date | null)[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value as string | number | boolean | Date | null);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`User\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    return users.findUnique({ where: { id: args.where.id }, select: args.select }, conn);
  },

  async count(where?: Record<string, never>, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT COUNT(*) AS c FROM `User`", [], conn);
    return Number(row?.c ?? 0);
  },
};
