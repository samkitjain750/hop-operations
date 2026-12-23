import "./load-env.js";
import mysql from "mysql2/promise";
import { resolvePoolOptions } from "../src/lib/db/config.js";

function getDatabaseName(): string {
  return (resolvePoolOptions().database as string) || "hop_management";
}

export async function ensureDatabase() {
  const opts = resolvePoolOptions();
  const dbName = getDatabaseName();
  const { database: _db, ...rest } = opts;

  try {
    const conn = await mysql.createConnection({ ...rest, multipleStatements: true });
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await conn.end();
  } catch (error) {
    const err = error as { code?: string };
    if (err.code === "ER_ACCESS_DENIED_ERROR") {
      throw new Error(
        "MySQL access denied. Add your root password to backend/.env as MYSQL_PASSWORD=your_password " +
          "(or use DATABASE_URL=mysql://root:your_password@localhost:3306/hop_management).",
      );
    }
    throw error;
  }
}
