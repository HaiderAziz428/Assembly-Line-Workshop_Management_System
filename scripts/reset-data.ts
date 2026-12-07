import { config } from "dotenv";

config({ path: ".env.local" });

import fs from "node:fs/promises";
import path from "node:path";

import postgres from "postgres";

import { deletePhoto } from "@/lib/storage";

/**
 * Wipes the workshop's records for a fresh start, keeping the logins and
 * the setup.
 *
 *   npm run data:reset            dry run: counts what would go, changes nothing
 *   npm run data:reset -- --yes   back up, then wipe
 *
 * KEPT:    users (staff and admin), app_settings, reminder_rules.
 * WIPED:   every customer, vehicle, job card, invoice, payment, stock item,
 *          expense, reminder and photo — and the job / invoice number
 *          sequences restart at 1.
 *
 * Before anything is deleted, every table is written in full to
 * backups/pre-reset_<timestamp>.json and read back to check the row counts.
 * `npm run backup` needs pg_dump, which is often missing on Windows; this
 * file needs nothing, and is enough to re-insert every row.
 *
 * TRUNCATE rather than DELETE on purpose: the immutability triggers on
 * invoices and payments are row-level BEFORE DELETE/UPDATE triggers, which
 * TRUNCATE does not fire. They stay installed and keep guarding every
 * invoice written after the reset.
 */

const KEEP = ["users", "app_settings", "reminder_rules"] as const;

const WIPE = [
  "customers",
  "vehicles",
  "vehicle_owner_history",
  "job_cards",
  "job_items",
  "invoices",
  "invoice_lines",
  "payments",
  "stock_items",
  "stock_movements",
  "expenses",
  "reminders",
  "vehicle_photos",
] as const;

const SEQUENCES = ["job_no_seq", "invoice_no_seq"] as const;

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const sql = postgres(url, { max: 1, prepare: false });

async function counts(tables: readonly string[]) {
  const out: Record<string, number> = {};
  for (const t of tables) {
    const [row] = await sql<{ n: string }[]>`select count(*)::text as n from ${sql(t)}`;
    out[t] = Number(row?.n ?? 0);
  }
  return out;
}

async function main() {
  const confirmed = process.argv.includes("--yes");
  const host = new URL(url!).hostname;

  // A table nobody listed is a table nobody decided about. Stop.
  const present = (
    await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`
  ).map((r) => r.table_name);
  const known = new Set<string>([...KEEP, ...WIPE]);
  const unknown = present.filter((t) => !known.has(t));
  if (unknown.length) {
    throw new Error(
      `Unlisted tables: ${unknown.join(", ")}. Add each to KEEP or WIPE in this script first.`,
    );
  }

  const before = await counts([...WIPE, ...KEEP]);
  console.log(`Database host: ${host}\n`);
  console.log("Will be wiped:");
  for (const t of WIPE) console.log(`  ${t.padEnd(24)} ${before[t]}`);
  console.log("\nWill be kept:");
  for (const t of KEEP) console.log(`  ${t.padEnd(24)} ${before[t]}`);

  if (!confirmed) {
    console.log("\nDry run. Nothing was changed. Re-run with -- --yes to back up and wipe.");
    return;
  }

  // 1 — back up every table, then prove the file holds what we think.
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(process.cwd(), "backups", `pre-reset_${stamp}.json`);
  const dump: Record<string, unknown> = { takenAt: new Date().toISOString(), host, tables: {} };
  const tables = dump.tables as Record<string, unknown[]>;
  for (const t of [...WIPE, ...KEEP]) {
    tables[t] = Array.from(await sql`select * from ${sql(t)}`);
  }
  const seqs: Record<string, string> = {};
  for (const s of SEQUENCES) {
    const [row] = await sql<{ v: string }[]>`select last_value::text as v from ${sql(s)}`;
    seqs[s] = row?.v ?? "";
  }
  dump.sequences = seqs;

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(dump, null, 2), "utf8");

  const reread = JSON.parse(await fs.readFile(file, "utf8")) as {
    tables: Record<string, unknown[]>;
  };
  for (const t of [...WIPE, ...KEEP]) {
    if (reread.tables[t]?.length !== before[t]) {
      throw new Error(`Backup check failed for ${t}; nothing was deleted.`);
    }
  }
  console.log(`\nBackup written and verified: ${file}`);

  // Photo files live outside Postgres; collect their keys before the rows go.
  const photoKeys = (
    await sql<{ storage_key: string | null }[]>`select storage_key from vehicle_photos`
  ).map((r) => r.storage_key);

  // 2 — wipe, all or nothing.
  await sql.begin(async (tx) => {
    await tx`truncate table ${tx(WIPE as unknown as string[])} restart identity`;
    for (const s of SEQUENCES) {
      await tx`select setval(${s}::regclass, 1, false)`;
    }
  });

  // 3 — the photo files themselves. Best effort: a missing file is fine.
  for (const key of photoKeys) await deletePhoto(key);

  const after = await counts([...WIPE, ...KEEP]);
  const leftover = WIPE.filter((t) => after[t] !== 0);
  if (leftover.length) throw new Error(`Still has rows: ${leftover.join(", ")}`);

  console.log("\nWiped. Every record table is empty; job and invoice numbers restart at 1.");
  console.log(`Kept: ${KEEP.map((t) => `${t} (${after[t]})`).join(", ")}`);
  if (photoKeys.length) {
    console.log(`Removed ${photoKeys.length} photo record(s) and their files (${process.env.BLOB_READ_WRITE_TOKEN ? "Vercel Blob" : "local .uploads"}).`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
