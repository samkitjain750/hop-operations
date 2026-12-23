import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";

export type Partner = {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
};

function mapPartner(row: RowDataPacket): Partner {
  return {
    id: String(row.id),
    name: String(row.name),
    sortOrder: Number(row.sortOrder ?? 0),
    active: Boolean(row.active),
  };
}

export const partners = {
  async findMany(conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      "SELECT * FROM `Partner` WHERE active = 1 ORDER BY sortOrder ASC, name ASC",
      [],
      conn,
    );
    return rows.map(mapPartner);
  },

  async findAll(conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      "SELECT * FROM `Partner` ORDER BY sortOrder ASC, name ASC",
      [],
      conn,
    );
    return rows.map(mapPartner);
  },

  async findById(id: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>(
      "SELECT * FROM `Partner` WHERE id = ? LIMIT 1",
      [id],
      conn,
    );
    return row ? mapPartner(row) : null;
  },

  async updateName(id: string, name: string, conn?: Queryable) {
    await execute("UPDATE `Partner` SET name = ? WHERE id = ?", [name.trim().slice(0, 191), id], conn);
    return this.findById(id, conn);
  },

  async upsert(args: { id?: string; name: string; sortOrder?: number; active?: boolean }, conn?: Queryable) {
    const name = args.name.trim().slice(0, 191);
    if (!name) return null;
    const id =
      (args.id ?? "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, "")
        .slice(0, 32) || createId().slice(0, 12).toUpperCase();
    const existing = await this.findById(id, conn);
    if (existing) {
      await execute(
        "UPDATE `Partner` SET name = ?, sortOrder = ?, active = ? WHERE id = ?",
        [name, args.sortOrder ?? existing.sortOrder, args.active === false ? 0 : 1, id],
        conn,
      );
    } else {
      await execute(
        "INSERT INTO `Partner` (id, name, sortOrder, active) VALUES (?, ?, ?, ?)",
        [id, name, args.sortOrder ?? 0, args.active === false ? 0 : 1],
        conn,
      );
    }
    return this.findById(id, conn);
  },
};
