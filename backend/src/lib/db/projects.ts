import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapProject } from "@/lib/db/rows.js";
import type { ProjectWithRelations } from "@/lib/db/types.js";
import { projectVisibilityWhereSql } from "@/lib/projects/access.js";

function buildProjectWhere(where: Record<string, unknown>, params: unknown[]): string {
  const clauses: string[] = [];
  if (where.createdById) {
    clauses.push("p.createdById = ?");
    params.push(where.createdById);
  }
  if (where.name && typeof where.name === "object" && "contains" in (where.name as object)) {
    clauses.push("p.name LIKE ?");
    params.push(`%${(where.name as { contains: string }).contains}%`);
  }
  if (where.endDate && typeof where.endDate === "object") {
    const ed = where.endDate as { not?: null; gte?: Date };
    if ("not" in ed) clauses.push("p.endDate IS NOT NULL");
    if (ed.gte) {
      clauses.push("p.endDate >= ?");
      params.push(ed.gte);
    }
  }
  if (where.status && typeof where.status === "object" && "in" in (where.status as object)) {
    const statuses = (where.status as { in: string[] }).in;
    clauses.push(`p.status IN (${statuses.map(() => "?").join(",")})`);
    params.push(...statuses);
  }
  if (where.OR && Array.isArray(where.OR)) {
    const orParts: string[] = [];
    for (const part of where.OR as Record<string, unknown>[]) {
      if (part.createdById) {
        orParts.push("p.createdById = ?");
        params.push(part.createdById);
      } else if (part.members && typeof part.members === "object") {
        const m = part.members as { some: { employee: { userId: string } } };
        orParts.push(
          "EXISTS (SELECT 1 FROM `ProjectMember` pm JOIN `Employee` e ON e.id = pm.employeeId WHERE pm.projectId = p.id AND e.userId = ?)",
        );
        params.push(m.some.employee.userId);
      }
    }
    if (orParts.length) clauses.push(`(${orParts.join(" OR ")})`);
  }
  if (where.visibilityUserId && typeof where.visibilityUserId === "string") {
    const { sql, params: visParams } = projectVisibilityWhereSql(where.visibilityUserId);
    clauses.push(sql);
    params.push(...visParams);
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

async function attachProjectRelations(projects: ProjectWithRelations[], conn?: Queryable): Promise<ProjectWithRelations[]> {
  if (!projects.length) return projects;
  const ids = projects.map((p) => p.id);
  const placeholders = ids.map(() => "?").join(",");
  const taskRows = await query<RowDataPacket>(`SELECT * FROM \`Task\` WHERE projectId IN (${placeholders})`, ids, conn);
  const memberRows = await query<RowDataPacket>(
    `SELECT pm.*, e.id AS emp_id, e.userId AS emp_userId
     FROM \`ProjectMember\` pm
     JOIN \`Employee\` e ON e.id = pm.employeeId
     WHERE pm.projectId IN (${placeholders})`,
    ids,
    conn,
  );
  return projects.map((project) => ({
    ...project,
    tasks: taskRows.filter((t) => String(t.projectId) === project.id),
    members: memberRows
      .filter((m) => String(m.projectId) === project.id)
      .map((m) => ({ employeeId: String(m.employeeId), employee: { userId: String(m.emp_userId) } })),
  }));
}

export const projects = {
  async findMany(
    args?: {
      where?: Record<string, unknown>;
      include?: { tasks?: boolean; members?: boolean };
      orderBy?: { createdAt?: "desc"; updatedAt?: "desc" };
      take?: number;
      select?: Record<string, boolean>;
    },
    conn?: Queryable,
  ) {
    const params: unknown[] = [];
    let sql = "SELECT p.* FROM `Project` p";
    if (args?.where) sql += ` ${buildProjectWhere(args.where, params)}`;
    if (args?.orderBy?.updatedAt === "desc") sql += " ORDER BY p.updatedAt DESC";
    else if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY p.createdAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    if (args?.select && !args?.include?.members && !args?.include?.tasks) {
      return rows.map((row) => {
        const picked: Record<string, unknown> = {};
        for (const key of Object.keys(args.select!)) {
          if (args.select![key]) picked[key] = row[key];
        }
        return picked;
      });
    }
    let list: ProjectWithRelations[] = rows.map(mapProject);
    if (args?.include?.tasks || args?.include?.members) {
      list = await attachProjectRelations(list, conn);
    }
    return list;
  },

  async findUnique(args: { where: { id: string }; select?: Record<string, boolean> }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ? LIMIT 1", [args.where.id], conn);
    if (!row) return null;
    if (args.select) {
      const picked: Record<string, unknown> = {};
      for (const key of Object.keys(args.select)) {
        if (args.select[key]) picked[key] = row[key];
      }
      if (picked.members) {
        const memberRows = await query<RowDataPacket>(
          `SELECT pm.*, e.userId FROM \`ProjectMember\` pm JOIN \`Employee\` e ON e.id = pm.employeeId WHERE pm.projectId = ?`,
          [args.where.id],
          conn,
        );
        picked.members = memberRows.map((m) => ({ employee: { userId: String(m.userId) } }));
      }
      return picked;
    }
    return mapProject(row);
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    const now = new Date();
    const budget =
      d.budget != null && d.budget !== "" ? Number(d.budget) : null;
    await execute(
      `INSERT INTO \`Project\` (id, name, description, clientName, clientEmail, startDate, endDate, budget, status, paymentStatus, createdById, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        d.name,
        d.description ?? null,
        d.clientName ?? null,
        d.clientEmail ?? null,
        d.startDate ?? null,
        d.endDate ?? null,
        Number.isFinite(budget) ? budget : null,
        d.status ?? "PLANNING",
        d.paymentStatus ?? "PENDING",
        d.createdById,
        now,
        now,
      ],
      conn,
    );
    const members = d.members as { create?: { employeeId: string }[] } | undefined;
    if (members?.create?.length) {
      for (const m of members.create) {
        const memberId = createId();
        await execute(
          "INSERT INTO `ProjectMember` (id, projectId, employeeId, createdAt) VALUES (?, ?, ?, ?)",
          [memberId, id, m.employeeId, now],
          conn,
        );
      }
    }
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [id], conn);
    return mapProject(row!);
  },

  async update(args: { where: { id: string }; data: Record<string, unknown> }, conn?: Queryable) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`Project\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [args.where.id], conn);
    return mapProject(row!);
  },

  async updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const sets = Object.entries(args.data).map(([k, v]) => {
      params.push(v);
      return `\`${k}\` = ?`;
    });
    const whereParts: string[] = [];
    if (args.where.id) {
      whereParts.push("id = ?");
      params.push(args.where.id);
    }
    if (args.where.reminderTwoDaySent === false) {
      whereParts.push("reminderTwoDaySent = false");
    }
    if (args.where.reminderOneDaySent === false) {
      whereParts.push("reminderOneDaySent = false");
    }
    const result = await execute(`UPDATE \`Project\` SET ${sets.join(", ")} WHERE ${whereParts.join(" AND ")}`, params, conn);
    return { count: result.affectedRows };
  },

  async count(args?: { where?: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const where = args?.where ? buildProjectWhere(args.where, params) : "";
    const row = await queryOne<RowDataPacket>(`SELECT COUNT(*) AS c FROM \`Project\` p ${where}`, params, conn);
    return Number(row?.c ?? 0);
  },

  async listVisibleProjectIds(userId: string, role: string, conn?: Queryable): Promise<string[]> {
    if (role === "ADMIN") {
      const rows = await query<RowDataPacket>("SELECT id FROM `Project`", [], conn);
      return rows.map((r) => String(r.id));
    }
    const { sql, params } = projectVisibilityWhereSql(userId);
    const rows = await query<RowDataPacket>(`SELECT p.id FROM \`Project\` p WHERE ${sql}`, params, conn);
    return rows.map((r) => String(r.id));
  },
};
