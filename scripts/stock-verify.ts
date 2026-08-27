import { config } from "dotenv";

config({ path: ".env.local" });

import { asc, eq, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { stock_items, stock_movements } from "@/lib/db/schema";
import { formatPKR } from "@/lib/money";
import { quantityFromMovements, roundQty, stockLevel } from "@/lib/stock";

/**
 * Reconciles the cached `qty_on_hand` against the movement ledger.
 *
 *   npm run stock:verify           report only
 *   npm run stock:verify -- --fix  write an adjustment movement for each
 *                                  mismatch, bringing the cache back in line
 *
 * If the two ever disagree, the ledger is right — it is the record of what
 * physically happened, and the cache exists only so the stock screen is one
 * row read instead of an aggregate.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { max: 1, prepare: false });
const db = drizzle(client, { schema: { stock_items, stock_movements } });

async function main() {
  const fix = process.argv.includes("--fix");

  const items = await db
    .select({
      id: stock_items.id,
      name: stock_items.name,
      qtyOnHand: stock_items.qtyOnHand,
      reorderLevel: stock_items.reorderLevel,
      lastCostPaisa: stock_items.lastCostPaisa,
    })
    .from(stock_items)
    .where(isNull(stock_items.deletedAt))
    .orderBy(asc(stock_items.name));

  if (items.length === 0) {
    console.log("\nNo stock items to check.\n");
    await client.end();
    return;
  }

  const movements = await db
    .select({
      stockItemId: stock_movements.stockItemId,
      delta: stock_movements.delta,
    })
    .from(stock_movements);

  const byItem = new Map<string, number[]>();
  for (const m of movements) {
    const list = byItem.get(m.stockItemId) ?? [];
    list.push(Number(m.delta));
    byItem.set(m.stockItemId, list);
  }

  const mismatches: {
    id: string;
    name: string;
    cached: number;
    ledger: number;
  }[] = [];

  let lowCount = 0;
  let negativeCount = 0;
  let valuePaisa = 0;

  for (const item of items) {
    const cached = Number(item.qtyOnHand);
    const ledger = quantityFromMovements(byItem.get(item.id) ?? []);

    if (roundQty(cached) !== ledger) {
      mismatches.push({ id: item.id, name: item.name, cached, ledger });
    }

    const level = stockLevel(cached, Number(item.reorderLevel));
    if (level === "low") lowCount++;
    if (level === "negative") negativeCount++;

    valuePaisa += Math.round((item.lastCostPaisa ?? 0) * Math.max(0, cached));
  }

  console.log(
    `\n${items.length} stock items · ${movements.length} movements\n` +
      `  low or at reorder level : ${lowCount}\n` +
      `  negative on the shelf   : ${negativeCount}\n` +
      `  value at last cost      : ${formatPKR(valuePaisa)}\n`,
  );

  if (mismatches.length === 0) {
    console.log("Cached quantities agree with the ledger. 0 mismatches.\n");
    await client.end();
    return;
  }

  console.log(`${mismatches.length} MISMATCH(ES):\n`);
  for (const m of mismatches) {
    console.log(
      `  ${m.name}\n    cached ${m.cached}, ledger says ${m.ledger} (out by ${roundQty(m.cached - m.ledger)})`,
    );
  }

  if (!fix) {
    console.log(
      "\nThe ledger is right. Re-run with --fix to write an adjustment " +
        "movement bringing each cache back in line.\n",
    );
    await client.end();
    process.exit(1);
  }

  console.log("\nWriting adjustments…");
  for (const m of mismatches) {
    // Correct through the ledger, never by writing qty_on_hand directly —
    // the correction has to be as visible as anything else that moved.
    const delta = roundQty(m.ledger - m.cached);
    await db.transaction(async (tx) => {
      if (delta !== 0) {
        await tx.insert(stock_movements).values({
          stockItemId: m.id,
          delta: String(delta),
          reason: "adjustment",
          note: `stock:verify reconciliation — cache read ${m.cached}, ledger ${m.ledger}`,
        });
      }
      // The new movement is part of the ledger too, so the cache lands on
      // the ledger total either way.
      await tx
        .update(stock_items)
        .set({ qtyOnHand: String(m.ledger), updatedAt: new Date() })
        .where(eq(stock_items.id, m.id));
    });
    console.log(`  ${m.name} → ${m.ledger}`);
  }

  // Prove it took.
  const after = await db
    .select({
      id: stock_items.id,
      qtyOnHand: stock_items.qtyOnHand,
      ledger: sql<string>`(
        select coalesce(sum(delta), 0) from ${stock_movements} m
        where m.stock_item_id = ${stock_items}.id
      )`,
    })
    .from(stock_items)
    .where(isNull(stock_items.deletedAt));

  const remaining = after.filter(
    (r) => roundQty(Number(r.qtyOnHand)) !== roundQty(Number(r.ledger)),
  );

  console.log(
    remaining.length === 0
      ? "\nReconciled. 0 mismatches remain.\n"
      : `\n${remaining.length} still out of line — look at these by hand.\n`,
  );

  await client.end();
  process.exit(remaining.length === 0 ? 0 : 1);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
