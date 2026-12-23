import "./load-env.js";
import { ensureDatabase } from "./ensure-database.js";
import { getPool } from "../src/lib/db/connection.js";
import { hashPassword } from "../src/lib/auth/password.js";
import { createId, execute, queryOne } from "../src/lib/db/connection.js";

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@hop.local";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "";
const ADMIN_NAME = process.env.SEED_ADMIN_NAME ?? "Admin User";
if (!ADMIN_PASSWORD) {
  console.error("Set SEED_ADMIN_PASSWORD in backend/.env before seeding.");
  process.exit(1);
}

async function main() {
  await ensureDatabase();
  const pool = getPool();

  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM `User` WHERE email = ? LIMIT 1",
    [ADMIN_EMAIL],
  );

  if (existing) {
    console.log(`Seed skipped: ${ADMIN_EMAIL} already exists.`);
    await pool.end();
    return;
  }

  const passwordHash = await hashPassword(ADMIN_PASSWORD);
  const userId = createId();
  const employeeId = createId();

  const now = new Date();
  await execute(
    "INSERT INTO `User` (id, email, passwordHash, fullName, role, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [userId, ADMIN_EMAIL, passwordHash, ADMIN_NAME, "ADMIN", now, now],
  );
  await execute(
    "INSERT INTO `Employee` (id, userId, department, designation, joiningDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [employeeId, userId, "Operations", "Administrator", now, now, now],
  );

  console.log("Seed complete.");
  console.log(`  Email:    ${ADMIN_EMAIL}`);
  console.log(`  Password: ${ADMIN_PASSWORD}`);
  if (ADMIN_EMAIL.endsWith("@hop.local") || ADMIN_EMAIL.endsWith(".local")) {
    console.warn("  Note: Use a real email in SEED_ADMIN_EMAIL for inbox verification codes.");
  }
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
