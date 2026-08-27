import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { config } from "dotenv";

config({ path: ".env.local" });

const run = promisify(execFile);

/**
 * npm run backup:verify
 *
 * The restore drill, automated.
 *
 * Takes the most recent dump in ./backups, restores it into a scratch
 * database, counts the rows in every table, compares them against the
 * live database, and throws the scratch database away.
 *
 * This exists because a backup that has never been restored is not a
 * backup — it is a file that is the right size. The failure modes are
 * quiet ones: a dump taken with an older pg_dump, a dump of the wrong
 * database, a dump truncated by a full disk. All three produce a
 * plausible-looking file and all three are only discovered by restoring.
 *
 *   npm run backup:verify              # the newest dump
 *   npm run backup:verify -- <file>    # a specific one
 */

const OUT_DIR = path.join(process.cwd(), "backups");
const DOCKER_IMAGE = "postgres:17";
const SCRATCH_DB = "al_restore_drill";

/** Tables whose row counts must match. */
const TABLES = [
  "customers",
  "vehicles",
  "job_cards",
  "job_items",
  "invoices",
  "invoice_lines",
  "payments",
  "stock_items",
  "stock_movements",
  "expenses",
  "reminders",
  "reminder_rules",
  "vehicle_photos",
  "users",
];

function newestDump(): string | null {
  if (!fs.existsSync(OUT_DIR)) return null;

  const files = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.endsWith(".dump"))
    .map((f) => ({ f, t: fs.statSync(path.join(OUT_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);

  return files[0] ? path.join(OUT_DIR, files[0].f) : null;
}

/**
 * The drill runs against a throwaway container, not the live server.
 *
 * Deliberately not the application's own database host: restoring into
 * anything the workshop depends on, even under another database name, is
 * how a drill turns into the incident it was meant to prevent.
 */
const CONTAINER = "al-restore-drill";

async function docker(args: string[], opts = {}) {
  return run("docker", args, { maxBuffer: 64 * 1024 * 1024, ...opts });
}

async function psql(sql: string): Promise<string> {
  const { stdout } = await docker([
    "exec",
    CONTAINER,
    "psql",
    "-U",
    "postgres",
    "-d",
    SCRATCH_DB,
    "-t",
    "-A",
    "-c",
    sql,
  ]);
  return stdout.trim();
}

async function liveCounts(): Promise<Record<string, number>> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });

  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    const rows = await sql.unsafe(`select count(*)::int as n from "${table}"`);
    counts[table] = Number(rows[0]!.n);
  }
  await sql.end();
  return counts;
}

async function cleanup() {
  await docker(["rm", "-f", CONTAINER]).catch(() => undefined);
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const explicit = process.argv[2];
  const dump = explicit ? path.resolve(explicit) : newestDump();

  if (!dump || !fs.existsSync(dump)) {
    console.error("No dump found in ./backups. Run `npm run backup` first.");
    process.exit(1);
  }

  const bytes = fs.statSync(dump).size;
  console.log(`Restoring ${path.basename(dump)} (${(bytes / 1048576).toFixed(2)} MB)`);
  console.log("into a throwaway container — the live database is not touched.\n");

  const live = await liveCounts();

  await cleanup();
  await docker([
    "run",
    "-d",
    "--name",
    CONTAINER,
    "-e",
    "POSTGRES_PASSWORD=postgres",
    "-e",
    `POSTGRES_DB=${SCRATCH_DB}`,
    DOCKER_IMAGE,
  ]);

  try {
    // Wait for the scratch server to accept connections.
    for (let i = 0; i < 60; i++) {
      try {
        await docker(["exec", CONTAINER, "pg_isready", "-U", "postgres"]);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    await docker(["cp", dump, `${CONTAINER}:/tmp/restore.dump`]);

    try {
      await docker([
        "exec",
        CONTAINER,
        "pg_restore",
        "--dbname",
        SCRATCH_DB,
        "--username",
        "postgres",
        "--no-owner",
        "--no-privileges",
        "/tmp/restore.dump",
      ]);
    } catch (error) {
      // pg_restore exits non-zero on warnings it has recovered from, so a
      // failure here is only real if the row counts below disagree.
      console.log("pg_restore reported warnings; checking the data anyway.\n");
      if (process.env.DEBUG) console.log(String(error));
    }

    let failed = 0;
    console.log("  table                  restored     live");
    console.log("  ---------------------------------------------");

    for (const table of TABLES) {
      const restored = Number(await psql(`select count(*) from "${table}"`));
      const expected = live[table] ?? 0;
      const ok = restored === expected;
      if (!ok) failed += 1;

      console.log(
        `  ${ok ? "PASS" : "FAIL"}  ${table.padEnd(18)}` +
          `${String(restored).padStart(8)} ${String(expected).padStart(8)}`,
      );
    }

    // Row counts prove the tables arrived. This proves the DATA did: an
    // invoice total is the number the workshop would actually be arguing
    // about if a restore were ever needed for real.
    const restoredTotal = await psql(
      "select coalesce(sum(total_paisa), 0) from invoices",
    );
    const postgres = (await import("postgres")).default;
    const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
    const liveTotalRows = await sql.unsafe(
      "select coalesce(sum(total_paisa), 0)::text as t from invoices",
    );
    await sql.end();
    const liveTotal = String(liveTotalRows[0]!.t);

    const totalsMatch = restoredTotal === liveTotal;
    if (!totalsMatch) failed += 1;
    console.log(
      `\n  ${totalsMatch ? "PASS" : "FAIL"}  invoiced total: restored ${restoredTotal} paisa, live ${liveTotal} paisa`,
    );

    if (failed > 0) {
      console.log(`\n${failed} check(s) failed. This dump is NOT a usable backup.`);
      process.exit(1);
    }

    console.log("\nRestore verified. This dump is a usable backup.");
  } finally {
    await cleanup();
  }
}

main().catch(async (error) => {
  console.error(error);
  await cleanup();
  process.exit(1);
});
