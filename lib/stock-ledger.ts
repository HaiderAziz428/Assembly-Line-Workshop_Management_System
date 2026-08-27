import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  stock_items,
  stock_movements,
  type MovementReason,
} from "@/lib/db/schema";
import { roundQty } from "@/lib/stock";

/**
 * The stock ledger.
 *
 * Deliberately NOT a "use server" module: these take a transaction handle,
 * and every export of a server-action file becomes a network-callable
 * endpoint. They are called from inside other actions' transactions.
 */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Every quantity change goes through here: one movement row and one matching
 * update to the cached total, in the same transaction. Nothing writes
 * `qty_on_hand` any other way, so "why is the count wrong" always has an
 * answer in the ledger.
 */
export async function applyMovement(
  tx: Tx,
  {
    stockItemId,
    delta,
    reason,
    jobCardId,
    unitCostPaisa,
    vendor,
    note,
    userId,
  }: {
    stockItemId: string;
    delta: number;
    reason: MovementReason;
    jobCardId?: string | null;
    unitCostPaisa?: number | null;
    vendor?: string | null;
    note?: string | null;
    userId?: string | null;
  },
) {
  const rounded = roundQty(delta);
  if (rounded === 0) return;

  await tx.insert(stock_movements).values({
    stockItemId,
    delta: String(rounded),
    reason,
    jobCardId: jobCardId ?? null,
    unitCostPaisa: unitCostPaisa ?? null,
    vendor: vendor ?? null,
    note: note ?? null,
    createdBy: userId ?? null,
  });

  await tx
    .update(stock_items)
    .set({
      qtyOnHand: sql`${stock_items.qtyOnHand} + ${String(rounded)}::numeric`,
      updatedAt: new Date(),
    })
    .where(eq(stock_items.id, stockItemId));
}

/**
 * Called from the job line editor. Exported so the item picker can warn
 * before saving, and so a line edit can settle the difference.
 */
export async function consumeForJob(
  tx: Tx,
  args: {
    stockItemId: string;
    qty: number;
    jobCardId: string;
    userId: string;
    note?: string;
  },
) {
  await applyMovement(tx, {
    stockItemId: args.stockItemId,
    // Consumption leaves the shelf.
    delta: -args.qty,
    reason: "used",
    jobCardId: args.jobCardId,
    note: args.note ?? null,
    userId: args.userId,
  });
}

/** Deleting a stock line puts the part back, as a movement of its own. */
export async function returnToStock(
  tx: Tx,
  args: {
    stockItemId: string;
    qty: number;
    jobCardId: string;
    userId: string;
  },
) {
  await applyMovement(tx, {
    stockItemId: args.stockItemId,
    delta: args.qty,
    reason: "return",
    jobCardId: args.jobCardId,
    note: "Line removed from the job card",
    userId: args.userId,
  });
}

/** Editing a quantity writes the difference, never an edit of the original. */
export async function adjustForJobLine(
  tx: Tx,
  args: {
    stockItemId: string;
    delta: number;
    jobCardId: string;
    userId: string;
  },
) {
  await applyMovement(tx, {
    stockItemId: args.stockItemId,
    delta: args.delta,
    // A correction to what was used is still consumption, signed either way.
    reason: args.delta > 0 ? "return" : "used",
    jobCardId: args.jobCardId,
    note: "Quantity corrected on the job card",
    userId: args.userId,
  });
}

