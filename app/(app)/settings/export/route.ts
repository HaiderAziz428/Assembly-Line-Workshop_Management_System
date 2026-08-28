import JSZip from "jszip";

import { DESTRUCTIVE_ROLES, requireUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import {
  customers,
  expenses,
  invoice_lines,
  invoices,
  job_cards,
  job_items,
  payments,
  reminders,
  stock_items,
  stock_movements,
  vehicle_photos,
  vehicles,
} from "@/lib/db/schema";
import { todayPK } from "@/lib/periods";
import { toCsv } from "@/lib/reports/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Every table, as CSV, in one ZIP.
 *
 * This is not the backup — `npm run backup` is, and it produces something
 * pg_restore can rebuild a database from. This is the workshop's data in a
 * format that outlives this application: if the project is abandoned in
 * five years, these files still open in Excel and still say who owned
 * which car and what they paid.
 *
 * Raw values throughout, same rule as the report exports: paisa as
 * integers, timestamps as ISO. Someone has to do arithmetic on this.
 */

/** Excel on a Windows machine reads UTF-8 as Latin-1 without a BOM. */
const BOM = "﻿";

/**
 * Drizzle hands back the TypeScript property names; this export uses the
 * database column names instead.
 *
 * The point of these files is to outlive the application. In five years the
 * person reading them will have the schema, not this codebase, and
 * `total_paisa` matching the column it came from is worth more than
 * `totalPaisa` matching a property that no longer exists anywhere.
 */
function toColumnNames(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = value;
  }
  return out;
}

export async function GET() {
  // The whole business in one file, including every customer's phone
  // number. Owner-only.
  await requireUser(DESTRUCTIVE_ROLES);

  const zip = new JSZip();

  /*
   * Every table the workshop's history lives in. Soft-deleted rows are
   * INCLUDED, with their deleted_at column: this is an archive, and a
   * customer deleted by accident last March is exactly the thing somebody
   * will one day come looking for.
   */
  const tables: [string, () => Promise<Record<string, unknown>[]>][] = [
    ["customers", () => db.select().from(customers)],
    ["vehicles", () => db.select().from(vehicles)],
    ["job_cards", () => db.select().from(job_cards)],
    ["job_items", () => db.select().from(job_items)],
    ["invoices", () => db.select().from(invoices)],
    ["invoice_lines", () => db.select().from(invoice_lines)],
    ["payments", () => db.select().from(payments)],
    ["stock_items", () => db.select().from(stock_items)],
    ["stock_movements", () => db.select().from(stock_movements)],
    ["expenses", () => db.select().from(expenses)],
    ["reminders", () => db.select().from(reminders)],
    // The rows, not the images. The images are in blob storage and are
    // downloaded from there.
    ["vehicle_photos", () => db.select().from(vehicle_photos)],
  ];

  const counts: string[] = [];

  for (const [name, query] of tables) {
    const rows = (await query()) as Record<string, unknown>[];
    counts.push(`${name}: ${rows.length}`);
    // An empty table still gets a file, so its absence never has to be
    // interpreted as an export that went wrong.
    zip.file(
      `${name}.csv`,
      BOM + (rows.length > 0 ? toCsv(rows.map(toColumnNames)) : ""),
    );
  }

  const day = todayPK();
  zip.file(
    "README.txt",
    [
      `Assembly Line — full data export, ${day}`,
      "",
      "One CSV per table. Values are raw so they can be calculated on:",
      "  - money is an integer count of PAISA. Divide by 100 for rupees.",
      "  - timestamps are ISO 8601 in UTC.",
      "  - dates (spent_on, due_date) are calendar days in Asia/Karachi.",
      "  - rows with a deleted_at are soft-deleted but kept here on purpose.",
      "",
      "Row counts at export:",
      ...counts.map((c) => `  ${c}`),
      "",
      "This is a readable copy, not a restorable backup.",
      "For that, run: npm run backup",
    ].join("\n"),
  );

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="assembly-line-export_${day}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
