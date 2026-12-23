import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";

const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

export type ChatStatusType = "TEXT" | "IMAGE" | "VIDEO";

export type ChatStatusRow = {
  id: string;
  userId: string;
  type: ChatStatusType;
  body: string | null;
  mediaPath: string | null;
  bgColor: string | null;
  expiresAt: Date;
  createdAt: Date;
  fullName?: string;
  avatarPath?: string | null;
  viewedByMe?: boolean;
  viewCount?: number;
  reactions?: Array<{ userId: string; emoji: string; fullName: string }>;
};

function mapStatus(row: RowDataPacket, extras?: Partial<ChatStatusRow>): ChatStatusRow {
  return {
    id: String(row.id),
    userId: String(row.userId),
    type: row.type as ChatStatusType,
    body: row.body != null ? String(row.body) : null,
    mediaPath: row.mediaPath != null ? String(row.mediaPath) : null,
    bgColor: row.bgColor != null ? String(row.bgColor) : null,
    expiresAt: new Date(row.expiresAt),
    createdAt: new Date(row.createdAt),
    fullName: row.fullName != null ? String(row.fullName) : undefined,
    avatarPath: row.avatarPath != null ? String(row.avatarPath) : row.avatarPath === null ? null : undefined,
    viewedByMe: row.viewedByMe != null ? Boolean(row.viewedByMe) : extras?.viewedByMe,
    viewCount: row.viewCount != null ? Number(row.viewCount) : extras?.viewCount,
    reactions: extras?.reactions,
  };
}

async function loadReactions(statusIds: string[], conn?: Queryable) {
  if (!statusIds.length) return new Map<string, ChatStatusRow["reactions"]>();
  const placeholders = statusIds.map(() => "?").join(",");
  const rows = await query<RowDataPacket>(
    `SELECT r.statusId, r.userId, r.emoji, u.fullName
     FROM \`ChatStatusReaction\` r
     INNER JOIN \`User\` u ON u.id = r.userId
     WHERE r.statusId IN (${placeholders})`,
    statusIds,
    conn,
  );
  const map = new Map<string, NonNullable<ChatStatusRow["reactions"]>>();
  for (const row of rows) {
    const sid = String(row.statusId);
    if (!map.has(sid)) map.set(sid, []);
    map.get(sid)!.push({ userId: String(row.userId), emoji: String(row.emoji), fullName: String(row.fullName) });
  }
  return map;
}

export const chatStatuses = {
  ttlMs: STATUS_TTL_MS,

  async purgeExpired(conn?: Queryable) {
    await execute("DELETE FROM `ChatStatus` WHERE expiresAt < NOW(3)", [], conn);
  },

  async create(
    args: { userId: string; type: ChatStatusType; body?: string | null; mediaPath?: string | null; bgColor?: string | null },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + STATUS_TTL_MS);
    await execute(
      `INSERT INTO \`ChatStatus\` (id, userId, type, body, mediaPath, bgColor, expiresAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, args.userId, args.type, args.body ?? null, args.mediaPath ?? null, args.bgColor ?? null, expiresAt, now],
      conn,
    );
    return chatStatuses.findById(id, args.userId, conn);
  },

  async findById(id: string, viewerId?: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT s.*, u.fullName, u.avatarPath,
        (SELECT COUNT(*) FROM \`ChatStatusView\` v WHERE v.statusId = s.id) AS viewCount,
        EXISTS(SELECT 1 FROM \`ChatStatusView\` v WHERE v.statusId = s.id AND v.viewerId = ?) AS viewedByMe
       FROM \`ChatStatus\` s
       INNER JOIN \`User\` u ON u.id = s.userId
       WHERE s.id = ? AND s.expiresAt > NOW(3)
       LIMIT 1`,
      [viewerId ?? "", id],
      conn,
    );
    if (!row) return null;
    const reactions = (await loadReactions([id], conn)).get(id);
    return mapStatus(row, { reactions });
  },

  async listForUser(userId: string, viewerId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT s.*, u.fullName, u.avatarPath,
        (SELECT COUNT(*) FROM \`ChatStatusView\` v WHERE v.statusId = s.id) AS viewCount,
        EXISTS(SELECT 1 FROM \`ChatStatusView\` v WHERE v.statusId = s.id AND v.viewerId = ?) AS viewedByMe
       FROM \`ChatStatus\` s
       INNER JOIN \`User\` u ON u.id = s.userId
       WHERE s.userId = ? AND s.expiresAt > NOW(3)
       ORDER BY s.createdAt ASC`,
      [viewerId, userId],
      conn,
    );
    const ids = rows.map((r) => String(r.id));
    const reactionMap = await loadReactions(ids, conn);
    return rows.map((r) => mapStatus(r, { reactions: reactionMap.get(String(r.id)) }));
  },

  async listRings(viewerId: string, conn?: Queryable) {
    await chatStatuses.purgeExpired(conn);
    const rows = await query<RowDataPacket>(
      `SELECT s.userId, u.fullName, u.avatarPath,
        MIN(s.createdAt) AS firstAt,
        MAX(s.createdAt) AS lastAt,
        SUM(CASE WHEN v.viewerId IS NULL AND s.userId != ? THEN 1 ELSE 0 END) AS unviewedCount,
        COUNT(*) AS itemCount
       FROM \`ChatStatus\` s
       INNER JOIN \`User\` u ON u.id = s.userId
       LEFT JOIN \`ChatStatusView\` v ON v.statusId = s.id AND v.viewerId = ?
       WHERE s.expiresAt > NOW(3) AND u.isActive = 1
       GROUP BY s.userId, u.fullName, u.avatarPath
       ORDER BY (s.userId = ?) DESC, unviewedCount DESC, MAX(s.createdAt) DESC`,
      [viewerId, viewerId, viewerId],
      conn,
    );
    return rows.map((r) => ({
      userId: String(r.userId),
      fullName: String(r.fullName),
      avatarPath: r.avatarPath != null ? String(r.avatarPath) : null,
      itemCount: Number(r.itemCount),
      hasUnviewed: Number(r.unviewedCount) > 0,
      lastAt: new Date(r.lastAt),
    }));
  },

  async markViewed(statusId: string, viewerId: string, conn?: Queryable) {
    const status = await chatStatuses.findById(statusId, viewerId, conn);
    if (!status) return null;
    if (status.userId === viewerId) return status;
    await execute(
      `INSERT IGNORE INTO \`ChatStatusView\` (statusId, viewerId, viewedAt) VALUES (?, ?, NOW(3))`,
      [statusId, viewerId],
      conn,
    );
    return chatStatuses.findById(statusId, viewerId, conn);
  },

  async listViewers(statusId: string, ownerId: string, conn?: Queryable) {
    const status = await queryOne<RowDataPacket>("SELECT userId FROM `ChatStatus` WHERE id = ? LIMIT 1", [statusId], conn);
    if (!status || String(status.userId) !== ownerId) return [];
    const rows = await query<RowDataPacket>(
      `SELECT v.viewerId, v.viewedAt, u.fullName, u.avatarPath
       FROM \`ChatStatusView\` v
       INNER JOIN \`User\` u ON u.id = v.viewerId
       WHERE v.statusId = ?
       ORDER BY v.viewedAt DESC`,
      [statusId],
      conn,
    );
    return rows.map((r) => ({
      userId: String(r.viewerId),
      fullName: String(r.fullName),
      avatarPath: r.avatarPath != null ? String(r.avatarPath) : null,
      viewedAt: new Date(r.viewedAt),
    }));
  },

  async toggleReaction(statusId: string, userId: string, emoji: string, conn?: Queryable) {
    const existing = await queryOne<RowDataPacket>(
      "SELECT emoji FROM `ChatStatusReaction` WHERE statusId = ? AND userId = ? LIMIT 1",
      [statusId, userId],
      conn,
    );
    if (existing && String(existing.emoji) === emoji) {
      await execute("DELETE FROM `ChatStatusReaction` WHERE statusId = ? AND userId = ?", [statusId, userId], conn);
    } else if (existing) {
      await execute("UPDATE `ChatStatusReaction` SET emoji = ? WHERE statusId = ? AND userId = ?", [emoji, statusId, userId], conn);
    } else {
      await execute(
        "INSERT INTO `ChatStatusReaction` (statusId, userId, emoji, createdAt) VALUES (?, ?, ?, NOW(3))",
        [statusId, userId, emoji],
        conn,
      );
    }
    return (await loadReactions([statusId], conn)).get(statusId) ?? [];
  },

  async delete(statusId: string, userId: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT userId FROM `ChatStatus` WHERE id = ? LIMIT 1", [statusId], conn);
    if (!row || String(row.userId) !== userId) return false;
    await execute("DELETE FROM `ChatStatus` WHERE id = ?", [statusId], conn);
    return true;
  },
};
