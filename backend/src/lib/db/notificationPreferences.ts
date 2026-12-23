import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { execute, query, queryOne } from "@/lib/db/connection.js";

export type NotificationPrefsRow = {
  userId: string;
  taskReminders: boolean;
  attendanceAlerts: boolean;
  projectUpdates: boolean;
  weeklyDigest: boolean;
  updatedAt: Date;
};

const defaults: Omit<NotificationPrefsRow, "userId" | "updatedAt"> = {
  taskReminders: true,
  attendanceAlerts: true,
  projectUpdates: true,
  weeklyDigest: false,
};

function mapRow(row: RowDataPacket): NotificationPrefsRow {
  return {
    userId: String(row.userId),
    taskReminders: Boolean(row.taskReminders),
    attendanceAlerts: Boolean(row.attendanceAlerts),
    projectUpdates: Boolean(row.projectUpdates),
    weeklyDigest: Boolean(row.weeklyDigest),
    updatedAt: new Date(row.updatedAt),
  };
}

export const notificationPreferences = {
  defaults,

  async findUnique(args: { where: { userId: string } }, conn?: Queryable): Promise<NotificationPrefsRow> {
    const row = await queryOne<RowDataPacket>(
      "SELECT * FROM `UserNotificationPreference` WHERE userId = ? LIMIT 1",
      [args.where.userId],
      conn,
    );
    if (!row) {
      return { userId: args.where.userId, ...defaults, updatedAt: new Date() };
    }
    return mapRow(row);
  },

  async upsert(args: { where: { userId: string }; data: Partial<typeof defaults> }, conn?: Queryable) {
    const existing = await queryOne<RowDataPacket>(
      "SELECT userId FROM `UserNotificationPreference` WHERE userId = ? LIMIT 1",
      [args.where.userId],
      conn,
    );
    const merged = { ...defaults, ...args.data };
    if (existing) {
      await execute(
        `UPDATE \`UserNotificationPreference\`
         SET taskReminders = ?, attendanceAlerts = ?, projectUpdates = ?, weeklyDigest = ?, updatedAt = ?
         WHERE userId = ?`,
        [
          merged.taskReminders,
          merged.attendanceAlerts,
          merged.projectUpdates,
          merged.weeklyDigest,
          new Date(),
          args.where.userId,
        ],
        conn,
      );
    } else {
      await execute(
        `INSERT INTO \`UserNotificationPreference\`
         (userId, taskReminders, attendanceAlerts, projectUpdates, weeklyDigest, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          args.where.userId,
          merged.taskReminders,
          merged.attendanceAlerts,
          merged.projectUpdates,
          merged.weeklyDigest,
          new Date(),
        ],
        conn,
      );
    }
    return this.findUnique({ where: { userId: args.where.userId } }, conn);
  },

  async findManyByUserIds(userIds: string[], conn?: Queryable) {
    if (userIds.length === 0) return new Map<string, NotificationPrefsRow>();
    const placeholders = userIds.map(() => "?").join(", ");
    const rows = await query<RowDataPacket>(
      `SELECT * FROM \`UserNotificationPreference\` WHERE userId IN (${placeholders})`,
      userIds,
      conn,
    );
    const map = new Map<string, NotificationPrefsRow>();
    for (const row of rows) {
      map.set(String(row.userId), mapRow(row));
    }
    for (const id of userIds) {
      if (!map.has(id)) map.set(id, { userId: id, ...defaults, updatedAt: new Date() });
    }
    return map;
  },
};
