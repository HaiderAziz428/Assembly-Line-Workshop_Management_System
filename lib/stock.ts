import type { MovementReason, StockCategory, StockUnit } from "@/lib/db/schema";

/**
 * Quantities carry two decimals — 2.5 litres of oil, half a set. Stored as
 * `numeric(10,2)` and handled here as a number rounded to that precision, so
 * a float never accumulates drift across a ledger.
 */
export function roundQty(qty: number): number {
  // The epsilon nudge makes half-up rounding behave the way a person expects.
  // Without it 1.005 rounds *down*, because it is stored as 1.00499999…, and
  // a litre going missing from the ledger is not worth the surprise.
  const nudge = Number.EPSILON * Math.max(1, Math.abs(qty));
  return Math.round((qty + Math.sign(qty) * nudge) * 100) / 100;
}

/** The ledger is the truth; this is how a quantity is recomputed from it. */
export function quantityFromMovements(deltas: readonly number[]): number {
  return roundQty(deltas.reduce((sum, d) => sum + roundQty(d), 0));
}

export type StockLevel = "negative" | "low" | "ok";

/**
 * Negative means the shelf owes more than it holds — the part went out and
 * was never booked in. It is allowed (see below) but must be obvious.
 */
export function stockLevel(qtyOnHand: number, reorderLevel: number): StockLevel {
  if (qtyOnHand < 0) return "negative";
  if (qtyOnHand <= reorderLevel) return "low";
  return "ok";
}

export const LEVEL_TONE: Record<StockLevel, string> = {
  negative: "bg-destructive/10 text-destructive",
  low: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  ok: "",
};

/**
 * Whether taking `qty` off the shelf would go negative.
 *
 * This is a *warning*, never a block. The part is physically in the
 * mechanic's hand; refusing to record it would make the job card a lie, and
 * the shelf count is the thing that is wrong, not the job.
 */
export function willGoNegative(qtyOnHand: number, qty: number): boolean {
  return roundQty(qtyOnHand - qty) < 0;
}

export function shortfallWarning(
  name: string,
  qtyOnHand: number,
  qty: number,
): string | null {
  if (!willGoNegative(qtyOnHand, qty)) return null;
  const after = roundQty(qtyOnHand - qty);
  return `Only ${qtyOnHand} of ${name} on the shelf. Recording this takes it to ${after} — the count needs reconciling.`;
}

/**
 * Editing the quantity on a stock line never edits the original movement.
 * It writes the difference, so the ledger reads as what actually happened.
 *
 * Returns the delta to append, or null when nothing changed.
 */
export function compensatingDelta(oldQty: number, newQty: number): number | null {
  // Consumption is negative, so a larger quantity is a further outflow.
  const delta = roundQty(oldQty - newQty);
  return delta === 0 ? null : delta;
}

export const REASON_LABEL: Record<MovementReason, string> = {
  purchase: "Purchase",
  used: "Used on a job",
  adjustment: "Adjustment",
  return: "Returned",
};

export const CATEGORY_LABEL: Record<StockCategory, string> = {
  oil: "Oil",
  filter: "Filter",
  plug: "Plug",
  fluid: "Fluid",
  consumable: "Consumable",
  other: "Other",
};

export const UNIT_LABEL: Record<StockUnit, string> = {
  pc: "pc",
  litre: "litre",
  set: "set",
};

/* ── margin ──────────────────────────────────────────────────────────── */

export type MarginLine = {
  kind: "labour" | "part";
  qty: number;
  costPaisa: number | null;
  lineTotalPaisa: number;
};

export type Margin = {
  revenuePaisa: number;
  partsCostPaisa: number;
  grossMarginPaisa: number;
  /** Null when there is no revenue to divide by. */
  marginPercent: number | null;
  /** Parts charged with no cost recorded — the margin is optimistic by that much. */
  partsWithoutCost: number;
};

/**
 * Gross margin = revenue − parts cost.
 *
 * Labour has no direct cost here, deliberately: the workshop does not track
 * mechanic hours per job, and inventing an hourly rate would produce a
 * confident wrong number. Every screen showing this must say what it means.
 */
export function jobMargin(lines: readonly MarginLine[]): Margin {
  const revenuePaisa = lines.reduce((sum, l) => sum + l.lineTotalPaisa, 0);

  const parts = lines.filter((l) => l.kind === "part");
  const partsCostPaisa = parts.reduce(
    (sum, l) => sum + Math.round((l.costPaisa ?? 0) * l.qty),
    0,
  );

  const grossMarginPaisa = revenuePaisa - partsCostPaisa;

  return {
    revenuePaisa,
    partsCostPaisa,
    grossMarginPaisa,
    marginPercent:
      revenuePaisa > 0
        ? Math.round((grossMarginPaisa / revenuePaisa) * 1000) / 10
        : null,
    partsWithoutCost: parts.filter((l) => l.costPaisa === null).length,
  };
}

/** Total value of what is on the shelf, at what it last cost. */
export function stockValuePaisa(
  items: readonly { qtyOnHand: number; lastCostPaisa: number | null }[],
): number {
  return items.reduce(
    (sum, i) => sum + Math.round((i.lastCostPaisa ?? 0) * Math.max(0, i.qtyOnHand)),
    0,
  );
}
