import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query } from "@/lib/db/connection.js";

export const chatMessageStars = {
  async isStarred(messageId: string, userId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT 1 FROM \`ChatMessageStar\` WHERE messageId = ? AND userId = ? LIMIT 1`,
      [messageId, userId],
      conn,
    );
    return rows.length > 0;
  },

  async toggle(messageId: string, userId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT id FROM \`ChatMessageStar\` WHERE messageId = ? AND userId = ? LIMIT 1`,
      [messageId, userId],
      conn,
    );
    if (rows[0]) {
      await execute(`DELETE FROM \`ChatMessageStar\` WHERE messageId = ? AND userId = ?`, [messageId, userId], conn);
      return false;
    }
    await execute(`INSERT INTO \`ChatMessageStar\` (id, messageId, userId) VALUES (?, ?, ?)`, [
      createId(),
      messageId,
      userId,
    ], conn);
    return true;
  },
};
