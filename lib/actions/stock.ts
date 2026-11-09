"use server";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/actions/customers";
import { ADMIN_ROLES, DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { limitSchema, queryTextSchema } from "@/lib/validation/queries";
import { db } from "@/lib/db";
import {
  job_cards,
  job_items,
  stock_items,
  stock_movements,
  type StockCategory,
  type StockUnit,
} from "@/lib/db/schema";
import { applyMovement } from "@/lib/stock-ledger";
import { jobMargin, roundQty, type MarginLine } from "@/lib/stock";
import {
  adjustSchema,
  promoteSchema,
  restockSchema,
  stockItemSchema,
  updateStockItemSchema,
} from "@/lib/validation/stock";

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: error.issues[0]?.message ?? "Check the form", fieldErrors };
}

const value = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

export type StockActionResult = ActionResult<{ id: string }>;

/* ── items ───────────────────────────────────────────────────────────── */

export async function createStockItem(
  formData: FormData,
): Promise<StockActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = stockItemSchema.safeParse({
    name: value(formData, "name"),
    category: value(formData, "category"),
    unit: value(formData, "unit") ?? "pc",
    reorderLevel: value(formData, "reorderLevel") ?? "0",
    salePricePaisa: value(formData, "salePrice"),
    notes: value(formData, "notes"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [row] = await db
    .insert(stock_items)
    .values({
      name: parsed.data.name,
      category: parsed.data.category ?? null,
      unit: parsed.data.unit,
      reorderLevel: String(parsed.data.reorderLevel),
      salePricePaisa: parsed.data.salePricePaisa,
      notes: parsed.data.notes ?? null,
      // Quantity starts at zero and only ever moves through the ledger.
      qtyOnHand: "0",
    })
    .returning({ id: stock_items.id });

  if (!row) return { ok: false, error: "Could not save that item" };

  revalidatePath("/stock");
  return { ok: true, data: { id: row.id } };
}

export async function updateStockItem(
  formData: FormData,
): Promise<StockActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = updateStockItemSchema.safeParse({
    id: value(formData, "id"),
    name: value(formData, "name"),
    category: value(formData, "category"),
    unit: value(formData, "unit") ?? "pc",
    reorderLevel: value(formData, "reorderLevel") ?? "0",
    salePricePaisa: value(formData, "salePrice"),
    notes: value(formData, "notes"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  // qty_on_hand is deliberately absent: it only moves through the ledger.
  await db
    .update(stock_items)
    .set({
      name: parsed.data.name,
      category: parsed.data.category ?? null,
      unit: parsed.data.unit,
      reorderLevel: String(parsed.data.reorderLevel),
      salePricePaisa: parsed.data.salePricePaisa,
      notes: parsed.data.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(stock_items.id, parsed.data.id), isNull(stock_items.deletedAt)));

  revalidatePath("/stock");
  revalidatePath(`/stock/${parsed.data.id}`);
  return { ok: true, data: { id: parsed.data.id } };
}

export async function softDeleteStockItem(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  await db
    .update(stock_items)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(stock_items.id, id), isNull(stock_items.deletedAt)));

  revalidatePath("/stock");
  return { ok: true, data: undefined };
}

/* ── movements ───────────────────────────────────────────────────────── */

/** One form, four fields. Deliberately not a purchase order system. */
export async function restockItem(
  formData: FormData,
): Promise<StockActionResult> {
  const user = await requireUser(ADMIN_ROLES);

  const parsed = restockSchema.safeParse({
    itemId: value(formData, "itemId"),
    qty: value(formData, "qty"),
    unitCostPaisa: value(formData, "unitCost"),
    vendor: value(formData, "vendor"),
    receivedAt: value(formData, "receivedAt"),
    note: value(formData, "note"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { itemId, qty, unitCostPaisa, vendor, note } = parsed.data;

  await db.transaction(async (tx) => {
    await applyMovement(tx, {
      stockItemId: itemId,
      delta: qty,
      reason: "purchase",
      unitCostPaisa,
      vendor: vendor ?? null,
      note: note ?? null,
      userId: user.id,
    });

    // The newest purchase price is what the next job line prefills from.
    await tx
      .update(stock_items)
      .set({ lastCostPaisa: unitCostPaisa, updatedAt: new Date() })
      .where(eq(stock_items.id, itemId));
  });

  revalidatePath("/stock");
  revalidatePath(`/stock/${itemId}`);
  return { ok: true, data: { id: itemId } };
}

/** A physical count that disagrees with the system, recorded as a movement. */
export async function adjustStock(
  formData: FormData,
): Promise<StockActionResult> {
  const user = await requireUser(ADMIN_ROLES);

  const parsed = adjustSchema.safeParse({
    itemId: value(formData, "itemId"),
    newQty: value(formData, "newQty"),
    note: value(formData, "note"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { itemId, newQty, note } = parsed.data;

  const [item] = await db
    .select({ qtyOnHand: stock_items.qtyOnHand })
    .from(stock_items)
    .where(eq(stock_items.id, itemId))
    .limit(1);

  if (!item) return { ok: false, error: "That item no longer exists" };

  const delta = roundQty(newQty - Number(item.qtyOnHand));
  if (delta === 0) {
    return { ok: false, error: "That is already the recorded quantity" };
  }

  await db.transaction(async (tx) => {
    await applyMovement(tx, {
      stockItemId: itemId,
      delta,
      reason: "adjustment",
      note,
      userId: user.id,
    });
  });

  revalidatePath("/stock");
  revalidatePath(`/stock/${itemId}`);
  return { ok: true, data: { id: itemId } };
}

/**
 * The stock list should grow from real usage, not from a data-entry session
 * nobody will ever do. This turns a market part that keeps recurring into a
 * shelf item, prefilled from what was actually bought.
 */
export async function promoteMarketPartToStock(
  formData: FormData,
): Promise<StockActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = promoteSchema.safeParse({
    jobItemId: value(formData, "jobItemId"),
    reorderLevel: value(formData, "reorderLevel") ?? "0",
    category: value(formData, "category"),
    unit: value(formData, "unit") ?? "pc",
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [item] = await db
    .select()
    .from(job_items)
    .where(eq(job_items.id, parsed.data.jobItemId))
    .limit(1);

  if (!item) return { ok: false, error: "That line no longer exists" };
  if (item.kind !== "part" || item.partSource !== "market") {
    return { ok: false, error: "Only a market part can be added to the stock list" };
  }
  if (item.stockItemId) {
    return { ok: false, error: "That line is already linked to a stock item" };
  }

  const [existing] = await db
    .select({ id: stock_items.id })
    .from(stock_items)
    .where(
      and(
        isNull(stock_items.deletedAt),
        sql`lower(${stock_items.name}) = lower(${item.description})`,
      ),
    )
    .limit(1);

  if (existing) {
    return {
      ok: false,
      error: "There is already a stock item with that name",
    };
  }

  const [row] = await db
    .insert(stock_items)
    .values({
      name: item.description,
      category: (parsed.data.category ?? null) as StockCategory | null,
      unit: parsed.data.unit as StockUnit,
      reorderLevel: String(parsed.data.reorderLevel ?? 0),
      salePricePaisa: item.unitPricePaisa,
      lastCostPaisa: item.costPaisa,
      // No opening quantity: the part on this job was bought and fitted, it
      // never sat on the shelf. Restock to put some there.
      qtyOnHand: "0",
      notes: item.vendor ? `First bought from ${item.vendor}` : null,
    })
    .returning({ id: stock_items.id });

  if (!row) return { ok: false, error: "Could not add that to the stock list" };

  revalidatePath("/stock");
  revalidatePath(`/jobs/${item.jobCardId}`);
  return { ok: true, data: { id: row.id } };
}

/* ── reads ───────────────────────────────────────────────────────────── */

export type StockRow = {
  id: string;
  name: string;
  category: StockCategory | null;
  unit: StockUnit;
  qtyOnHand: number;
  reorderLevel: number;
  lastCostPaisa: number | null;
  salePricePaisa: number;
};

const toRow = (r: Record<string, unknown>): StockRow => ({
  ...(r as StockRow),
  qtyOnHand: Number(r.qtyOnHand ?? 0),
  reorderLevel: Number(r.reorderLevel ?? 0),
  lastCostPaisa: r.lastCostPaisa === null ? null : Number(r.lastCostPaisa),
  salePricePaisa: Number(r.salePricePaisa ?? 0),
});

const itemSelect = {
  id: stock_items.id,
  name: stock_items.name,
  category: stock_items.category,
  unit: stock_items.unit,
  qtyOnHand: stock_items.qtyOnHand,
  reorderLevel: stock_items.reorderLevel,
  lastCostPaisa: stock_items.lastCostPaisa,
  salePricePaisa: stock_items.salePricePaisa,
};

/** Low stock first — this list exists to be acted on. */
/** Takes nothing: the stock screen filters in the browser. */
export async function listStock(): Promise<StockRow[]> {
  await requireUser(ADMIN_ROLES);

  const rows = await db
    .select(itemSelect)
    .from(stock_items)
    .where(isNull(stock_items.deletedAt))
    .orderBy(
      sql`case
        when ${stock_items.qtyOnHand} < 0 then 0
        when ${stock_items.qtyOnHand} <= ${stock_items.reorderLevel} then 1
        else 2 end`,
      asc(stock_items.name),
    );

  return rows.map(toRow);
}

/** The list to check before going to the market. */
export async function getLowStock(limit?: number): Promise<StockRow[]> {
  await requireUser(ADMIN_ROLES);
  const rowCap = limitSchema.parse(limit ?? 200);

  const rows = await db
    .select(itemSelect)
    .from(stock_items)
    .where(
      and(
        isNull(stock_items.deletedAt),
        sql`${stock_items.qtyOnHand} <= ${stock_items.reorderLevel}`,
      ),
    )
    .orderBy(asc(stock_items.qtyOnHand), asc(stock_items.name))
    .limit(rowCap);

  return rows.map(toRow);
}

export async function getStockItem(id: string) {
  await requireUser(ADMIN_ROLES);

  const [item] = await db
    .select()
    .from(stock_items)
    .where(and(eq(stock_items.id, id), isNull(stock_items.deletedAt)))
    .limit(1);

  if (!item) return null;

  const movements = await db
    .select({
      id: stock_movements.id,
      delta: stock_movements.delta,
      reason: stock_movements.reason,
      unitCostPaisa: stock_movements.unitCostPaisa,
      vendor: stock_movements.vendor,
      note: stock_movements.note,
      createdAt: stock_movements.createdAt,
      jobCardId: stock_movements.jobCardId,
      jobNo: job_cards.jobNo,
    })
    .from(stock_movements)
    .leftJoin(job_cards, eq(stock_movements.jobCardId, job_cards.id))
    .where(eq(stock_movements.stockItemId, id))
    .orderBy(desc(stock_movements.createdAt));

  // Units sold, and what they averaged — the numbers that say whether an
  // item is worth keeping on the shelf.
  const used = movements.filter((m) => m.reason === "used");
  const unitsSold = used.reduce((sum, m) => sum + Math.abs(Number(m.delta)), 0);
  const purchases = movements.filter(
    (m) => m.reason === "purchase" && m.unitCostPaisa !== null,
  );
  const averageCostPaisa =
    purchases.length > 0
      ? Math.round(
          purchases.reduce((sum, m) => sum + (m.unitCostPaisa ?? 0), 0) /
            purchases.length,
        )
      : null;

  return {
    item: {
      ...item,
      qtyOnHand: Number(item.qtyOnHand),
      reorderLevel: Number(item.reorderLevel),
    },
    movements: movements.map((m) => ({ ...m, delta: Number(m.delta) })),
    unitsSold: roundQty(unitsSold),
    averageCostPaisa,
  };
}

/** For the part picker on a job line. */
export async function searchStock(query: string): Promise<StockRow[]> {
  const user = await getCurrentUser();

  const q = queryTextSchema.parse(query);

  const rows = await db
    .select(itemSelect)
    .from(stock_items)
    .where(
      and(
        isNull(stock_items.deletedAt),
        q.length >= 2
          ? sql`${stock_items.name} ilike ${"%" + q + "%"}`
          : undefined,
      ),
    )
    .orderBy(asc(stock_items.name))
    .limit(12);

  // Employees pick parts by name and quantity. What the workshop paid stays
  // on the server, and addJobItem records it from there.
  return rows
    .map(toRow)
    .map((r) => (isAdminRole(user.role) ? r : { ...r, lastCostPaisa: null }));
}

/* ── margin ──────────────────────────────────────────────────────────── */

/**
 * Gross margin for a job: revenue minus what the parts cost.
 *
 * Labour carries no cost here — the workshop does not track mechanic hours,
 * and inventing a rate would produce a confident wrong number.
 */
export async function getJobMargin(jobCardId: string) {
  await requireUser(ADMIN_ROLES);

  const lines = await db
    .select({
      kind: job_items.kind,
      qty: job_items.qty,
      costPaisa: job_items.costPaisa,
      lineTotalPaisa: job_items.lineTotalPaisa,
    })
    .from(job_items)
    .where(eq(job_items.jobCardId, jobCardId));

  return jobMargin(
    lines.map<MarginLine>((l) => ({
      kind: l.kind,
      qty: Number(l.qty),
      costPaisa: l.costPaisa === null ? null : Number(l.costPaisa),
      lineTotalPaisa: Number(l.lineTotalPaisa),
    })),
  );
}

/** The same figures for an invoice, via the job card it came from. */
/**
 * The margin behind an invoice.
 *
 * Authenticates in its own right rather than relying on getJobMargin
 * doing it: this is cost and profit, it is an endpoint of its own, and
 * inherited protection is the kind that disappears in a refactor without
 * anybody noticing.
 */
export async function getInvoiceMargin(jobCardId: string) {
  await requireUser(ADMIN_ROLES);
  return getJobMargin(jobCardId);
}
