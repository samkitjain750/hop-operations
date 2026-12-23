import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapTask } from "@/lib/db/rows.js";
import { taskSubtasks } from "@/lib/db/taskSubtasks.js";
import { taskVisibilityWhereSql } from "@/lib/projects/access.js";

function buildTaskWhere(where: Record<string, unknown>, params: unknown[]): string {
  const clauses: string[] = [];
  if (where.status) {
    if (typeof where.status === "string") {
      clauses.push("t.status = ?");
      params.push(where.status);
    } else if (typeof where.status === "object" && "not" in (where.status as object)) {
      clauses.push("t.status <> 'DONE'");
    }
  }
  if (where.assigneeId && typeof where.assigneeId === "object" && "not" in (where.assigneeId as object)) {
    clauses.push("t.assigneeId IS NOT NULL");
  }
  if (where.assigneeId) {
    clauses.push("t.assigneeId = ?");
    params.push(where.assigneeId);
  }
  if (where.createdById) {
    clauses.push("t.createdById = ?");
    params.push(where.createdById);
  }
  if (where.projectId) {
    clauses.push("t.projectId = ?");
    params.push(where.projectId);
  }
  if (where.dueDate && typeof where.dueDate === "object" && "not" in (where.dueDate as object)) {
    clauses.push("t.dueDate IS NOT NULL");
  }
  if (where.OR && Array.isArray(where.OR)) {
    const orParts = (where.OR as Record<string, unknown>[]).map((part) => {
      if (part.assigneeId) {
        params.push(part.assigneeId);
        return "t.assigneeId = ?";
      }
      if (part.createdById) {
        params.push(part.createdById);
        return "t.createdById = ?";
      }
      if (part.collaboratorUserId) {
        params.push(part.collaboratorUserId);
        return "EXISTS (SELECT 1 FROM `TaskCollaborator` tc WHERE tc.taskId = t.id AND tc.userId = ?)";
      }
      return "1=1";
    });
    clauses.push(`(${orParts.join(" OR ")})`);
  }
  if (where.title && typeof where.title === "object" && "contains" in (where.title as object)) {
    clauses.push("t.title LIKE ?");
    params.push(`%${(where.title as { contains: string }).contains}%`);
  }
  if (where.createdById && typeof where.createdById === "object" && "in" in (where.createdById as object)) {
    const ids = (where.createdById as { in: string[] }).in;
    clauses.push(`t.createdById IN (${ids.map(() => "?").join(",")})`);
    params.push(...ids);
  }
  if (where.visibilityUserId && typeof where.visibilityUserId === "string") {
    const { sql, params: visParams } = taskVisibilityWhereSql(where.visibilityUserId);
    clauses.push(sql);
    params.push(...visParams);
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

async function mapTasksWithIncludes(
  rows: RowDataPacket[],
  include?: { assignee?: boolean; project?: boolean; subtasks?: boolean },
  conn?: Queryable,
) {
  const allSubtasks =
    include?.subtasks && rows.length > 0
      ? await taskSubtasks.findManyByTaskIds(rows.map((r) => String(r.id)), conn)
      : [];
  const subtasksByTask = new Map<string, typeof allSubtasks>();
  for (const st of allSubtasks) {
    const list = subtasksByTask.get(st.taskId) ?? [];
    list.push(st);
    subtasksByTask.set(st.taskId, list);
  }

  return Promise.all(
    rows.map(async (row) => {
      const assignee = include?.assignee && row.assigneeId
        ? await queryOne<RowDataPacket>("SELECT * FROM `User` WHERE id = ?", [row.assigneeId], conn)
        : null;
      const project = include?.project && row.projectId
        ? await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [row.projectId], conn)
        : null;
      const subtasks = include?.subtasks ? (subtasksByTask.get(String(row.id)) ?? []) : undefined;
      return mapTask(row, assignee, project, subtasks);
    }),
  );
}

export const tasks = {
  async findMany(
    args?: {
      where?: Record<string, unknown>;
      include?: { assignee?: boolean; project?: boolean; subtasks?: boolean };
      orderBy?: { createdAt?: "desc"; updatedAt?: "desc" };
      take?: number;
      select?: Record<string, boolean>;
    },
    conn?: Queryable,
  ) {
    const params: unknown[] = [];
    let sql = `SELECT t.*,
      (SELECT COUNT(*) FROM \`TaskComment\` tc WHERE tc.taskId = t.id) AS commentCount,
      (SELECT COUNT(*) FROM \`TaskAttachment\` ta WHERE ta.taskId = t.id) AS attachmentCount,
      (SELECT COUNT(*) FROM \`TaskCollaborator\` tcol WHERE tcol.taskId = t.id) AS collaboratorCount,
      COALESCE(t.progress, 0) AS progress
      FROM \`Task\` t`;
    if (args?.where) sql += ` ${buildTaskWhere(args.where, params)}`;
    if (args?.orderBy?.updatedAt === "desc") sql += " ORDER BY t.updatedAt DESC";
    else if (args?.orderBy?.createdAt === "desc") sql += " ORDER BY t.createdAt DESC";
    if (args?.take) sql += ` LIMIT ${Number(args.take)}`;
    const rows = await query<RowDataPacket>(sql, params, conn);
    if (args?.select) {
      return rows.map((row) => {
        const picked: Record<string, unknown> = {};
        for (const key of Object.keys(args.select!)) {
          if (args.select![key]) picked[key] = row[key];
        }
        return picked;
      });
    }
    return mapTasksWithIncludes(rows, args?.include, conn);
  },

  async findUnique(
    args: {
      where: { id: string };
      select?: Record<string, boolean>;
      include?: { assignee?: boolean; project?: boolean; subtasks?: boolean };
    },
    conn?: Queryable,
  ) {
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Task` WHERE id = ? LIMIT 1", [args.where.id], conn);
    if (!row) return null;
    if (args.select) {
      const picked: Record<string, unknown> = {};
      for (const key of Object.keys(args.select)) {
        if (args.select[key]) picked[key] = row[key];
      }
      return picked;
    }
    const [task] = await mapTasksWithIncludes([row], args.include, conn);
    return task;
  },

  async create(args: { data: Record<string, unknown> }, conn?: Queryable) {
    const id = createId();
    const d = args.data;
    const now = new Date();
    const estimated =
      d.estimatedHours != null && d.estimatedHours !== "" ? Number(d.estimatedHours) : null;
    await execute(
      `INSERT INTO \`Task\` (id, title, description, status, priority, dueDate, estimatedHours, assigneeId, projectId, createdById, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        d.title,
        d.description ?? null,
        d.status ?? "TODO",
        d.priority ?? "MEDIUM",
        d.dueDate ?? null,
        Number.isFinite(estimated) ? estimated : null,
        d.assigneeId || null,
        d.projectId || null,
        d.createdById,
        now,
        now,
      ],
      conn,
    );
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Task` WHERE id = ?", [id], conn);
    return mapTask(row!);
  },

  async update(
    args: {
      where: { id: string };
      data: Record<string, unknown>;
      include?: { assignee?: boolean; project?: boolean; subtasks?: boolean };
    },
    conn?: Queryable,
  ) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`Task\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    return tasks.findUnique({ where: { id: args.where.id }, include: args.include }, conn);
  },

  async delete(args: { where: { id: string } }, conn?: Queryable) {
    await execute("DELETE FROM `Task` WHERE id = ?", [args.where.id], conn);
  },

  async count(args?: { where?: Record<string, unknown> }, conn?: Queryable) {
    const params: unknown[] = [];
    const where = args?.where ? buildTaskWhere(args.where, params) : "";
    const row = await queryOne<RowDataPacket>(`SELECT COUNT(*) AS c FROM \`Task\` t ${where}`, params, conn);
    return Number(row?.c ?? 0);
  },
};
