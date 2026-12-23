/**
 * One-time repair for ActivityLog.createdAt.
 *
 * Before the pool pinned its session to UTC, `DEFAULT CURRENT_TIMESTAMP` used the MySQL server's local
 * zone while the app read the value as UTC, so existing rows are ahead by the server's UTC offset.
 *
 * Usage (dry run by default):
 *   npx tsx scripts/fix-activity-timezone.ts                # show what would change
 *   npx tsx scripts/fix-activity-timezone.ts --apply        # shift rows older than the cutoff
 *   npx tsx scripts/fix-activity-timezone.ts --apply --cutoff=2026-12-21T10:00:00Z
 *
 * The cutoff defaults to "now", so run it once, right after deploying the UTC session fix.
 */
import "../src/lib/load-env.js";
import { getPool } from "../src/lib/db/connection.js";

async function main() {
  const apply = process.argv.includes("--apply");
  const cutoffArg = process.argv.find((a) => a.startsWith("--cutoff="))?.slice("--cutoff=".length);
  const cutoff = cutoffArg ? new Date(cutoffArg) : new Date();
  if (Number.isNaN(cutoff.getTime())) throw new Error("Invalid --cutoff value");

  const pool = getPool();
  // Offset between the server's own zone and UTC, in minutes (IST = 330). The pool pins sessions
  // to UTC, so ask from a connection that is switched back to the server zone.
  const probe = await pool.getConnection();
  await probe.query("SET time_zone = 'SYSTEM'");
  const [offsetRows] = await probe.query<import("mysql2").RowDataPacket[]>(
    "SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS offsetMinutes",
  );
  probe.release();
  const serverOffset = Number(offsetRows[0]?.offsetMinutes ?? 0);
  console.log(`Server local zone is UTC${serverOffset >= 0 ? "+" : ""}${serverOffset} min (cutoff ${cutoff.toISOString()}).`);
  if (!serverOffset) {
    console.log("Server already runs in UTC; nothing to repair.");
    await pool.end();
    return;
  }

  const [[count]] = (await pool.query("SELECT COUNT(*) AS n FROM `ActivityLog` WHERE createdAt < ?", [cutoff])) as [
    import("mysql2").RowDataPacket[],
    unknown,
  ];
  console.log(`${count.n} ActivityLog rows are older than the cutoff.`);

  if (!apply) {
    console.log("Dry run. Re-run with --apply to shift them.");
  } else {
    const [result] = await pool.query<import("mysql2").ResultSetHeader>(
      "UPDATE `ActivityLog` SET createdAt = DATE_SUB(createdAt, INTERVAL ? MINUTE) WHERE createdAt < ?",
      [serverOffset, cutoff],
    );
    console.log(`Shifted ${result.affectedRows} rows by -${serverOffset} min.`);
  }
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
