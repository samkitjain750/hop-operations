import "dotenv/config";
import { getPool } from "../src/lib/db/connection.js";

/** Tables not used by the mysql2 app (Prisma leftovers / unused schema). */
const EXTRA_TABLES = ["Comment", "_prisma_migrations"] as const;

async function main() {
  const pool = getPool();
  for (const table of EXTRA_TABLES) {
    await pool.query(`DROP TABLE IF EXISTS \`${table}\``);
    console.log(`Dropped table: ${table}`);
  }
  console.log("Cleanup complete.");
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
