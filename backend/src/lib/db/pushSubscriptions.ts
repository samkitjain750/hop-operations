import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export const pushSubscriptions = {
  async upsert(args: {
    where: { endpoint: string };
    create: { userId: string; endpoint: string; p256dh: string; auth: string };
    update: { userId: string; p256dh: string; auth: string };
  }, conn?: Queryable) {
    await execute(
      `INSERT INTO \`PushSubscription\` (id, userId, endpoint, p256dh, auth)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE userId = VALUES(userId), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
      [createId(), args.create.userId, args.create.endpoint, args.create.p256dh, args.create.auth],
      conn,
    );
  },

  async deleteMany(args: { where: { endpoint?: string; userId?: string } }, conn?: Queryable) {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (args.where.endpoint) {
      clauses.push("endpoint = ?");
      params.push(args.where.endpoint);
    }
    if (args.where.userId) {
      clauses.push("userId = ?");
      params.push(args.where.userId);
    }
    await execute(`DELETE FROM \`PushSubscription\` WHERE ${clauses.join(" AND ")}`, params, conn);
  },

  async findMany(args: { where: { userId: { in: string[] } } }, conn?: Queryable) {
    const ids = args.where.userId.in;
    if (!ids.length) return [];
    const rows = await query<RowDataPacket>(
      `SELECT * FROM \`PushSubscription\` WHERE userId IN (${ids.map(() => "?").join(",")})`,
      ids,
      conn,
    );
    return rows.map((row) => ({
      id: String(row.id),
      userId: String(row.userId),
      endpoint: String(row.endpoint),
      p256dh: String(row.p256dh),
      auth: String(row.auth),
    }));
  },
};
