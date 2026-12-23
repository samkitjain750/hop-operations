import crypto from "node:crypto";
import mysql from "mysql2/promise";
import { resolvePoolOptions } from "@/lib/db/config.js";

let pool: mysql.Pool | null = null;

export function getPool() {
  if (!pool) {
    pool = mysql.createPool(resolvePoolOptions());
    // The pool reads and writes JS dates as UTC. Pin the session to UTC as well so
    // `DEFAULT CURRENT_TIMESTAMP` columns agree with it instead of using the server's local zone.
    pool.pool.on("connection", (connection) => {
      connection.query("SET time_zone = '+00:00'");
    });
  }
  return pool;
}

export async function pingDatabase() {
  await queryOne<{ ok: number }>("SELECT 1 AS ok");
}

export type Queryable = mysql.Pool | mysql.PoolConnection;

type SqlParams = (string | number | boolean | Date | null | Buffer)[];

export async function query<T>(sql: string, params: unknown[] = [], conn?: Queryable): Promise<T[]> {
  const executor = conn ?? getPool();
  const [rows] = await executor.query<mysql.RowDataPacket[]>(sql, params as SqlParams);
  return rows as T[];
}

export async function queryOne<T>(sql: string, params: unknown[] = [], conn?: Queryable): Promise<T | null> {
  const rows = await query<T>(sql, params, conn);
  return rows[0] ?? null;
}

export async function execute(sql: string, params: unknown[] = [], conn?: Queryable) {
  const executor = conn ?? getPool();
  const [result] = await executor.execute<mysql.ResultSetHeader>(sql, params as SqlParams);
  return result;
}

export async function transaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export function createId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 25);
}
