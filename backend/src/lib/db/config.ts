import type { PoolOptions } from "mysql2/promise";

const PLACEHOLDER_URL_RE = /mysql:\/\/user:password@/i;

export function isPlaceholderDatabaseUrl(url: string) {
  return PLACEHOLDER_URL_RE.test(url);
}

export function parseDatabaseUrl(url: string): PoolOptions {
  const parsed = new URL(url);
  if (!/^mysql2?:$/.test(parsed.protocol)) {
    throw new Error("DATABASE_URL must use the mysql:// scheme");
  }
  const database = parsed.pathname.replace(/^\//, "");
  if (!database) {
    throw new Error("DATABASE_URL must include a database name");
  }
  return {
    host: parsed.hostname || "localhost",
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || "root"),
    password: parsed.password
      ? decodeURIComponent(parsed.password)
      : (process.env.MYSQL_PASSWORD ?? ""),
    database,
    waitForConnections: true,
    connectionLimit: 10,
    timezone: "Z",
  };
}

/** Local dev fallback when .env still has the example DATABASE_URL. */
export function getLocalDevPoolOptions(): PoolOptions {
  return {
    host: process.env.MYSQL_HOST ?? "localhost",
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER ?? "root",
    password: process.env.MYSQL_PASSWORD ?? "",
    database: process.env.MYSQL_DATABASE ?? "hop_management",
    waitForConnections: true,
    connectionLimit: 10,
    timezone: "Z",
  };
}

export function resolvePoolOptions(): PoolOptions {
  const url = process.env.DATABASE_URL?.trim();
  if (url && !isPlaceholderDatabaseUrl(url)) {
    return parseDatabaseUrl(url);
  }
  if (process.env.MYSQL_USER || process.env.MYSQL_DATABASE) {
    return getLocalDevPoolOptions();
  }
  if (url && isPlaceholderDatabaseUrl(url)) {
    console.warn(
      "[db] DATABASE_URL still uses the .env.example placeholder; falling back to local MySQL (root@localhost/hop_management). Update backend/.env to silence this.",
    );
  }
  return getLocalDevPoolOptions();
}
