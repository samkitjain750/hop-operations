import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, queryOne } from "@/lib/db/connection.js";
export type VerificationPurpose = "LOGIN" | "SIGNUP" | "RESET_PASSWORD";

function mapRow(row: RowDataPacket) {
  return {
    id: String(row.id),
    email: String(row.email),
    purpose: row.purpose as VerificationPurpose,
    codeHash: String(row.codeHash),
    expiresAt: new Date(row.expiresAt),
    usedAt: row.usedAt ? new Date(row.usedAt) : null,
    createdAt: new Date(row.createdAt),
  };
}

export const emailVerificationCodes = {
  async create(
    args: { email: string; purpose: VerificationPurpose; codeHash: string; expiresAt: Date },
    conn?: Queryable,
  ) {
    const id = createId();
    const now = new Date();
    await execute(
      `INSERT INTO \`EmailVerificationCode\` (id, email, purpose, codeHash, expiresAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, args.email, args.purpose, args.codeHash, args.expiresAt, now],
      conn,
    );
    return { id, ...args, createdAt: now, usedAt: null };
  },

  async findLatest(args: { email: string; purpose: VerificationPurpose }, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      `SELECT * FROM \`EmailVerificationCode\`
       WHERE email = ? AND purpose = ?
       ORDER BY createdAt DESC LIMIT 1`,
      [args.email, args.purpose],
      conn,
    );
    return row ? mapRow(row) : null;
  },

  async findLatestValid(
    args: { email: string; purpose?: VerificationPurpose; purposes?: VerificationPurpose[] },
    conn?: Queryable,
  ) {
    const purposes = args.purposes ?? (args.purpose ? [args.purpose] : []);
    if (purposes.length === 0) return null;

    const placeholders = purposes.map(() => "?").join(", ");
    const row = await queryOne<RowDataPacket>(
      `SELECT * FROM \`EmailVerificationCode\`
       WHERE email = ? AND purpose IN (${placeholders}) AND usedAt IS NULL
       ORDER BY createdAt DESC LIMIT 1`,
      [args.email, ...purposes],
      conn,
    );
    if (!row) return null;
    const mapped = mapRow(row);
    if (mapped.expiresAt.getTime() <= Date.now()) return null;
    return mapped;
  },

  async markUsed(id: string, conn?: Queryable) {
    await execute("UPDATE `EmailVerificationCode` SET usedAt = ? WHERE id = ?", [new Date(), id], conn);
  },
};
