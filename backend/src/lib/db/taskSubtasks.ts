import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapSubtask } from "@/lib/db/rows.js";
import { getAvatarUrl } from "@/lib/avatar.js";

const SUBTASK_SELECT = `
  SELECT s.*,
    u.fullName AS createdByFullName,
    u.avatarPath AS createdByAvatarPath
  FROM \`TaskSubtask\` s
  LEFT JOIN \`User\` u ON u.id = s.createdById`;

function mapSubtaskRow(row: RowDataPacket) {
  const base = mapSubtask(row);
  const createdById = row.createdById != null ? String(row.createdById) : null;
  const createdByFullName = row.createdByFullName != null ? String(row.createdByFullName) : null;
  return {
    ...base,
    createdById,
    createdBy: createdByFullName
      ? {
          id: createdById ?? "",
          fullName: createdByFullName,
          avatarUrl: getAvatarUrl(row.createdByAvatarPath != null ? String(row.createdByAvatarPath) : null),
        }
      : null,
  };
}

export const taskSubtasks = {
  async findUnique(args: { where: { id: string } }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(`${SUBTASK_SELECT} WHERE s.id = ? LIMIT 1`, [args.where.id], conn);
    return row ? mapSubtaskRow(row) : null;
  },

  async findByTaskId(taskId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `${SUBTASK_SELECT} WHERE s.taskId = ? ORDER BY s.sortOrder ASC, s.createdAt ASC`,
      [taskId],
      conn,
    );
    return rows.map(mapSubtaskRow);
  },

  async findManyByTaskIds(taskIds: string[], conn?: Queryable) {
    if (taskIds.length === 0) return [] as ReturnType<typeof mapSubtaskRow>[];
    const placeholders = taskIds.map(() => "?").join(",");
    const rows = await query<RowDataPacket>(
      `${SUBTASK_SELECT} WHERE s.taskId IN (${placeholders}) ORDER BY s.sortOrder ASC, s.createdAt ASC`,
      taskIds,
      conn,
    );
    return rows.map(mapSubtaskRow);
  },

  async create(
    args: { data: { taskId: string; title: string; timeTakenMinutes?: number; createdById?: string | null } },
    conn?: Queryable,
  ) {
    const id = createId();
    const maxRow = await queryOne<RowDataPacket>(
      "SELECT COALESCE(MAX(sortOrder), -1) AS m FROM `TaskSubtask` WHERE taskId = ?",
      [args.data.taskId],
      conn,
    );
    const sortOrder = Number(maxRow?.m ?? -1) + 1;
    const now = new Date();
    await execute(
      `INSERT INTO \`TaskSubtask\` (id, taskId, title, timeTakenMinutes, sortOrder, createdById, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        args.data.taskId,
        args.data.title,
        args.data.timeTakenMinutes ?? 0,
        sortOrder,
        args.data.createdById ?? null,
        now,
        now,
      ],
      conn,
    );
    const row = await queryOne<RowDataPacket>(`${SUBTASK_SELECT} WHERE s.id = ?`, [id], conn);
    return mapSubtaskRow(row!);
  },

  async update(
    args: { where: { id: string }; data: { title?: string; isDone?: boolean; timeTakenMinutes?: number } },
    conn?: Queryable,
  ) {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(args.data)) {
      sets.push(`\`${key}\` = ?`);
      params.push(value);
    }
    params.push(args.where.id);
    await execute(`UPDATE \`TaskSubtask\` SET ${sets.join(", ")} WHERE id = ?`, params, conn);
    const row = await queryOne<RowDataPacket>(`${SUBTASK_SELECT} WHERE s.id = ?`, [args.where.id], conn);
    return row ? mapSubtaskRow(row) : null;
  },

  async delete(args: { where: { id: string } }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT taskId FROM `TaskSubtask` WHERE id = ?", [args.where.id], conn);
    await execute("DELETE FROM `TaskSubtask` WHERE id = ?", [args.where.id], conn);
    return row ? String(row.taskId) : null;
  },

  async sumTimeForTask(taskId: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      "SELECT COALESCE(SUM(timeTakenMinutes), 0) AS total FROM `TaskSubtask` WHERE taskId = ?",
      [taskId],
      conn,
    );
    return Number(row?.total ?? 0);
  },

  async syncTaskTimeTaken(taskId: string, conn?: Queryable) {
    const subtasks = await taskSubtasks.findByTaskId(taskId, conn);
    if (subtasks.length === 0) return null;
    const total = subtasks.reduce((sum, st) => sum + st.timeTakenMinutes, 0);
    await execute("UPDATE `Task` SET timeTakenMinutes = ? WHERE id = ?", [total, taskId], conn);
    return total;
  },
};
