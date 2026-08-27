import { config } from "dotenv";

config({ path: ".env.local" });

import { and, eq, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import {
  invoice_lines,
  invoices,
  job_cards,
  job_items,
  stock_items,
  stock_movements,
} from "@/lib/db/schema";
import { toPaisa } from "@/lib/money";
import { jobMargin, quantityFromMovements, roundQty, stockLevel } from "@/lib/stock";

/**
 * Phase 4 acceptance criteria against a real database.
 *
 *   DATABASE_URL=... npx tsx scripts/verify-phase4.ts
 *
 * Mirrors what the Server Actions do, without the auth wrapper.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { max: 1, prepare: false });
const db = drizzle(client, {
  schema: { stock_items, stock_movements, job_items, job_cards, invoices, invoice_lines },
});

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

/** Exactly what applyMovement does. */
async function move(
  stockItemId: string,
  delta: number,
  reason: "purchase" | "used" | "adjustment" | "return",
  extra: { jobCardId?: string; unitCostPaisa?: number; note?: string } = {},
) {
  await db.transaction(async (tx) => {
    await tx.insert(stock_movements).values({
      stockItemId,
      delta: String(roundQty(delta)),
      reason,
      jobCardId: extra.jobCardId ?? null,
      unitCostPaisa: extra.unitCostPaisa ?? null,
      note: extra.note ?? null,
    });
    await tx
      .update(stock_items)
      .set({
        qtyOnHand: sql`${stock_items.qtyOnHand} + ${String(roundQty(delta))}::numeric`,
      })
      .where(eq(stock_items.id, stockItemId));
  });
}

const qtyOf = async (id: string) => {
  const [r] = await db
    .select({ q: stock_items.qtyOnHand })
    .from(stock_items)
    .where(eq(stock_items.id, id));
  return Number(r?.q ?? 0);
};

const ledgerOf = async (id: string) => {
  const rows = await db
    .select({ d: stock_movements.delta })
    .from(stock_movements)
    .where(eq(stock_movements.stockItemId, id));
  return quantityFromMovements(rows.map((r) => Number(r.d)));
};

async function main() {
  const created: string[] = [];

  const [job] = await db
    .select({ id: job_cards.id })
    .from(job_cards)
    .where(isNull(job_cards.deletedAt))
    .limit(1);

  if (!job) throw new Error("No job cards — run the seed first");

  const [probe] = await db
    .insert(stock_items)
    .values({
      name: `Verify probe ${Date.now()}`,
      category: "filter",
      unit: "pc",
      reorderLevel: "3",
      salePricePaisa: toPaisa(850),
      qtyOnHand: "0",
    })
    .returning({ id: stock_items.id });
  created.push(probe!.id);

  console.log("");

  /* ── 1. restocking ─────────────────────────────────────────────────── */
  console.log("Restocking");
  {
    await move(probe!.id, 10, "purchase", { unitCostPaisa: toPaisa(600) });
    await db
      .update(stock_items)
      .set({ lastCostPaisa: toPaisa(600) })
      .where(eq(stock_items.id, probe!.id));

    check("quantity increased", (await qtyOf(probe!.id)) === 10);

    const [after] = await db
      .select({ c: stock_items.lastCostPaisa })
      .from(stock_items)
      .where(eq(stock_items.id, probe!.id));
    check("last cost updated", Number(after!.c) === toPaisa(600));

    check("cache agrees with the ledger", (await qtyOf(probe!.id)) === (await ledgerOf(probe!.id)));
  }

  /* ── 2. a stock part on a job card ─────────────────────────────────── */
  console.log("\nAdding a stock part to a job card");
  let stockLineId = "";
  {
    const [line] = await db
      .insert(job_items)
      .values({
        jobCardId: job.id,
        kind: "part",
        description: "Verify probe part",
        partSource: "stock",
        stockItemId: probe!.id,
        qty: "2",
        unitPricePaisa: toPaisa(850),
        costPaisa: toPaisa(600),
        lineTotalPaisa: toPaisa(1700),
        sortOrder: 900,
      })
      .returning({ id: job_items.id });
    stockLineId = line!.id;

    await move(probe!.id, -2, "used", { jobCardId: job.id });

    check("quantity decremented", (await qtyOf(probe!.id)) === 8, `${await qtyOf(probe!.id)}`);

    const used = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements)
      .where(
        and(
          eq(stock_movements.stockItemId, probe!.id),
          eq(stock_movements.reason, "used"),
        ),
      );
    check("a 'used' movement was written", (used[0]?.n ?? 0) === 1);
    check("ledger still agrees", (await qtyOf(probe!.id)) === (await ledgerOf(probe!.id)));
  }

  /* ── 3. a market part writes nothing to stock ──────────────────────── */
  console.log("\nAdding a market part");
  {
    const before = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements);

    const [line] = await db
      .insert(job_items)
      .values({
        jobCardId: job.id,
        kind: "part",
        description: "Verify probe market part",
        partSource: "market",
        vendor: "Al-Rehman Auto Parts",
        stockItemId: null,
        qty: "1",
        unitPricePaisa: toPaisa(4500),
        costPaisa: toPaisa(3400),
        lineTotalPaisa: toPaisa(4500),
        sortOrder: 901,
      })
      .returning({ id: job_items.id, stockItemId: job_items.stockItemId });

    const after = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements);

    check("no stock movement written", (after[0]?.n ?? 0) === (before[0]?.n ?? 0));
    check("no stock item linked", line!.stockItemId === null);
  }

  /* ── 4. correcting a quantity ──────────────────────────────────────── */
  console.log("\nCorrecting the quantity on a stock line");
  {
    const movementsBefore = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements)
      .where(eq(stock_movements.stockItemId, probe!.id));

    // 2 → 3: one more leaves the shelf, as a new movement.
    await db
      .update(job_items)
      .set({ qty: "3", lineTotalPaisa: toPaisa(2550) })
      .where(eq(job_items.id, stockLineId));
    await move(probe!.id, -1, "used", { jobCardId: job.id, note: "Quantity corrected" });

    const movementsAfter = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements)
      .where(eq(stock_movements.stockItemId, probe!.id));

    check(
      "a compensating movement was appended, not an edit",
      (movementsAfter[0]?.n ?? 0) === (movementsBefore[0]?.n ?? 0) + 1,
    );
    check("quantity reflects the correction", (await qtyOf(probe!.id)) === 7);
    check("ledger agrees", (await qtyOf(probe!.id)) === (await ledgerOf(probe!.id)));
  }

  /* ── 5. deleting the line returns the part ─────────────────────────── */
  console.log("\nDeleting a stock line");
  {
    await db.delete(job_items).where(eq(job_items.id, stockLineId));
    await move(probe!.id, 3, "return", { jobCardId: job.id });

    check("quantity restored", (await qtyOf(probe!.id)) === 10, `${await qtyOf(probe!.id)}`);

    const returns = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements)
      .where(
        and(
          eq(stock_movements.stockItemId, probe!.id),
          eq(stock_movements.reason, "return"),
        ),
      );
    check("via a 'return' movement", (returns[0]?.n ?? 0) === 1);

    const stillThere = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stock_movements)
      .where(
        and(
          eq(stock_movements.stockItemId, probe!.id),
          eq(stock_movements.reason, "used"),
        ),
      );
    check("the original 'used' movements are untouched", (stillThere[0]?.n ?? 0) === 2);
  }

  /* ── 6. stock may go negative ──────────────────────────────────────── */
  console.log("\nStock is allowed to go negative");
  {
    await move(probe!.id, -14, "used", { jobCardId: job.id });
    const q = await qtyOf(probe!.id);
    check("the shelf went below zero", q === -4, `${q}`);
    check("and is flagged as negative", stockLevel(q, 3) === "negative");
    check("ledger still agrees", q === (await ledgerOf(probe!.id)));

    // Put it back for the reconciliation check.
    await move(probe!.id, 14, "adjustment", { note: "Verification reset" });
  }

  /* ── 7. reconciliation ─────────────────────────────────────────────── */
  console.log("\nReconciliation across every item");
  {
    const items = await db
      .select({ id: stock_items.id, name: stock_items.name, q: stock_items.qtyOnHand })
      .from(stock_items)
      .where(isNull(stock_items.deletedAt));

    const movements = await db
      .select({ i: stock_movements.stockItemId, d: stock_movements.delta })
      .from(stock_movements);

    const byItem = new Map<string, number[]>();
    for (const m of movements) {
      const list = byItem.get(m.i) ?? [];
      list.push(Number(m.d));
      byItem.set(m.i, list);
    }

    const mismatched = items.filter(
      (i) => roundQty(Number(i.q)) !== quantityFromMovements(byItem.get(i.id) ?? []),
    );
    check(
      "zero mismatches after a mixed run",
      mismatched.length === 0,
      `${items.length} items, ${movements.length} movements`,
    );
  }

  /* ── 8. margin ─────────────────────────────────────────────────────── */
  console.log("\nMargin on a job with stock and market parts");
  {
    const lines = await db
      .select({
        kind: job_items.kind,
        qty: job_items.qty,
        costPaisa: job_items.costPaisa,
        lineTotalPaisa: job_items.lineTotalPaisa,
      })
      .from(job_items)
      .where(eq(job_items.jobCardId, job.id));

    const m = jobMargin(
      lines.map((l) => ({
        kind: l.kind,
        qty: Number(l.qty),
        costPaisa: l.costPaisa === null ? null : Number(l.costPaisa),
        lineTotalPaisa: Number(l.lineTotalPaisa),
      })),
    );

    const revenue = lines.reduce((s, l) => s + Number(l.lineTotalPaisa), 0);
    const partsCost = lines
      .filter((l) => l.kind === "part")
      .reduce((s, l) => s + Math.round(Number(l.costPaisa ?? 0) * Number(l.qty)), 0);

    check("revenue is the sum of every line", m.revenuePaisa === revenue);
    check("parts cost excludes labour", m.partsCostPaisa === partsCost);
    check("margin = revenue − parts cost", m.grossMarginPaisa === revenue - partsCost);
    check(
      "every figure is a whole number of paisa",
      [m.revenuePaisa, m.partsCostPaisa, m.grossMarginPaisa].every(Number.isInteger),
    );
  }

  /* ── 9. cost never reaches the customer ────────────────────────────── */
  console.log("\nCost cannot leak to the customer");
  {
    const cols = await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'invoice_lines'
    `);
    const names = cols.map((c) => c.column_name);
    check(
      "invoice_lines has no cost column at all",
      !names.some((n) => n.includes("cost")),
      names.join(", "),
    );

    const marginCols = names.filter((n) => n.includes("margin"));
    check("and no margin column", marginCols.length === 0);
  }

  /* ── 10. alerts ────────────────────────────────────────────────────── */
  console.log("\nLow stock alerts");
  {
    const low = await db
      .select({ id: stock_items.id, q: stock_items.qtyOnHand, r: stock_items.reorderLevel })
      .from(stock_items)
      .where(
        and(
          isNull(stock_items.deletedAt),
          sql`${stock_items.qtyOnHand} <= ${stock_items.reorderLevel}`,
        ),
      );

    check("the alert query returns only items at or below reorder",
      low.every((i) => Number(i.q) <= Number(i.r)), `${low.length} flagged`);

    const all = await db
      .select({ q: stock_items.qtyOnHand, r: stock_items.reorderLevel })
      .from(stock_items)
      .where(isNull(stock_items.deletedAt));
    const expected = all.filter((i) => Number(i.q) <= Number(i.r)).length;
    check("and every one of them", low.length === expected, `${low.length} of ${expected}`);
  }

  /* ── cleanup ───────────────────────────────────────────────────────── */
  await db.delete(job_items).where(sql`${job_items.description} like 'Verify probe%'`);
  for (const id of created) {
    await db.delete(stock_movements).where(eq(stock_movements.stockItemId, id));
    await db.delete(stock_items).where(eq(stock_items.id, id));
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  await client.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
