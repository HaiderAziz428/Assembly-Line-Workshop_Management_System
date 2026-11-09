"use server";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/actions/customers";
import { DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { limitSchema, queryTextSchema } from "@/lib/validation/queries";
import { uuidSchema } from "@/lib/validation/common";
import { db } from "@/lib/db";
import {
  ACTIVE_JOB_STATUSES,
  customers,
  job_cards,
  job_items,
  stock_items,
  vehicles,
  type JobStatus,
} from "@/lib/db/schema";
import {
  formatJobNo,
  lineTotalPaisa,
  requiresReason,
  requiresWorkRecorded,
  transitionError,
} from "@/lib/jobs";
import {
  adjustForJobLine,
  consumeForJob,
  returnToStock,
} from "@/lib/stock-ledger";
import { isAdminRole } from "@/lib/permissions";
import { compensatingDelta } from "@/lib/stock";
import {
  changeStatusSchema,
  createJobCardSchema,
  jobItemSchema,
  reorderSchema,
  updateJobCardSchema,
  updateJobItemSchema,
} from "@/lib/validation/jobs";

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: error.issues[0]?.message ?? "Check the form", fieldErrors };
}

function formValue(fd: FormData, key: string) {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
}

/* ── job cards ───────────────────────────────────────────────────────── */

export type JobActionResult = ActionResult<{ id: string; jobNo?: string }>;

/**
 * Creates a job card, taking its number from `job_no_seq` inside the same
 * transaction as the insert. Two cars arriving at once get two numbers;
 * `count(*) + 1` would give them the same one.
 *
 * The current owner is copied onto the card and never updated afterwards —
 * if the car is sold next year, this card still shows who paid.
 */
export async function createJobCard(
  formData: FormData,
): Promise<JobActionResult> {
  await getCurrentUser();

  const parsed = createJobCardSchema.safeParse({
    vehicleId: formValue(formData, "vehicleId"),
    complaint: formValue(formData, "complaint"),
    odometerKm: formValue(formData, "odometerKm"),
    promisedAt: formValue(formData, "promisedAt"),
    assignedTo: formValue(formData, "assignedTo"),
    diagnosis: formValue(formData, "diagnosis"),
    notes: formValue(formData, "notes"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [vehicle] = await db
    .select({ id: vehicles.id, customerId: vehicles.customerId })
    .from(vehicles)
    .where(
      and(eq(vehicles.id, parsed.data.vehicleId), isNull(vehicles.deletedAt)),
    )
    .limit(1);

  if (!vehicle) {
    return {
      ok: false,
      error: "Choose a vehicle for this job card",
      fieldErrors: { vehicleId: "Choose a vehicle" },
    };
  }

  const year = new Date().getFullYear();

  const created = await db.transaction(async (tx) => {
    const seqRows = await tx.execute<{ nextval: string }>(
      sql`select nextval('job_no_seq') as nextval`,
    );
    const seq = Number(seqRows[0]?.nextval ?? 0);
    const jobNo = formatJobNo(year, seq);

    const [row] = await tx
      .insert(job_cards)
      .values({
        jobNo,
        vehicleId: vehicle.id,
        customerId: vehicle.customerId,
        complaint: parsed.data.complaint,
        diagnosis: parsed.data.diagnosis ?? null,
        odometerKm: parsed.data.odometerKm,
        promisedAt: parsed.data.promisedAt ?? null,
        assignedTo: parsed.data.assignedTo ?? null,
        notes: parsed.data.notes ?? null,
      })
      .returning({ id: job_cards.id, jobNo: job_cards.jobNo });

    if (!row) throw new Error("job card insert failed");
    return row;
  });

  revalidatePath("/jobs");
  revalidatePath(`/vehicles/${vehicle.id}`);
  return { ok: true, data: created };
}

export async function updateJobCard(
  formData: FormData,
): Promise<JobActionResult> {
  await getCurrentUser();

  const parsed = updateJobCardSchema.safeParse({
    id: formValue(formData, "id"),
    complaint: formValue(formData, "complaint"),
    diagnosis: formValue(formData, "diagnosis"),
    odometerKm: formValue(formData, "odometerKm"),
    promisedAt: formValue(formData, "promisedAt"),
    assignedTo: formValue(formData, "assignedTo"),
    notes: formValue(formData, "notes"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  await db
    .update(job_cards)
    .set({
      complaint: parsed.data.complaint,
      diagnosis: parsed.data.diagnosis ?? null,
      odometerKm: parsed.data.odometerKm,
      promisedAt: parsed.data.promisedAt ?? null,
      assignedTo: parsed.data.assignedTo ?? null,
      notes: parsed.data.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(job_cards.id, parsed.data.id), isNull(job_cards.deletedAt)));

  revalidatePath("/jobs");
  revalidatePath(`/jobs/${parsed.data.id}`);
  return { ok: true, data: { id: parsed.data.id } };
}

/**
 * Status is its own action, never a generic field update — the transition
 * rules and `delivered_at` are the whole point.
 */
export async function changeJobStatus(
  formData: FormData,
): Promise<JobActionResult> {
  await getCurrentUser();

  const parsed = changeStatusSchema.safeParse({
    id: formValue(formData, "id"),
    status: formValue(formData, "status"),
    reason: formValue(formData, "reason"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { id, status: to, reason } = parsed.data;

  const [job] = await db
    .select({
      id: job_cards.id,
      status: job_cards.status,
      diagnosis: job_cards.diagnosis,
      notes: job_cards.notes,
      vehicleId: job_cards.vehicleId,
    })
    .from(job_cards)
    .where(and(eq(job_cards.id, id), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return { ok: false, error: "That job card no longer exists" };

  const from = job.status;
  if (from === to) return { ok: true, data: { id } };

  const refusal = transitionError(from, to);
  if (refusal) return { ok: false, error: refusal };

  // in_progress needs something to show for it.
  if (requiresWorkRecorded(to)) {
    const [counted] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(job_items)
      .where(eq(job_items.jobCardId, id));

    const hasWork = (counted?.n ?? 0) > 0 || Boolean(job.diagnosis?.trim());
    if (!hasWork) {
      return {
        ok: false,
        error: "Add a diagnosis or a line item before starting work",
      };
    }
  }

  if (requiresReason(to) && !reason?.trim()) {
    return {
      ok: false,
      error: "Give a reason for cancelling",
      fieldErrors: { reason: "A reason is required" },
    };
  }

  const notes = reason?.trim()
    ? [job.notes?.trim(), `Cancelled: ${reason.trim()}`]
        .filter(Boolean)
        .join("\n")
    : job.notes;

  await db
    .update(job_cards)
    .set({
      status: to,
      // Delivery time is recorded by the transition, never typed by hand.
      deliveredAt: to === "delivered" ? new Date() : null,
      notes: notes ?? null,
      updatedAt: new Date(),
    })
    .where(eq(job_cards.id, id));

  revalidatePath("/jobs");
  revalidatePath(`/jobs/${id}`);
  revalidatePath(`/vehicles/${job.vehicleId}`);
  return { ok: true, data: { id } };
}

export async function softDeleteJobCard(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);
  if (!uuidSchema.safeParse(id).success) {
    return { ok: false, error: "That job card no longer exists" };
  }

  const [job] = await db
    .select({ vehicleId: job_cards.vehicleId })
    .from(job_cards)
    .where(eq(job_cards.id, id))
    .limit(1);

  await db
    .update(job_cards)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(job_cards.id, id), isNull(job_cards.deletedAt)));

  revalidatePath("/jobs");
  if (job) revalidatePath(`/vehicles/${job.vehicleId}`);
  return { ok: true, data: undefined };
}

/* ── line items ──────────────────────────────────────────────────────── */

export type ItemActionResult = ActionResult<{ id: string }> & {
  fieldErrors?: Record<string, string>;
};

function itemValues(formData: FormData) {
  return {
    jobCardId: formValue(formData, "jobCardId"),
    kind: formValue(formData, "kind"),
    description: formValue(formData, "description"),
    partSource: formValue(formData, "partSource"),
    vendor: formValue(formData, "vendor"),
    qty: formValue(formData, "qty"),
    unitPricePaisa: formValue(formData, "unitPrice"),
    discountPaisa: formValue(formData, "discount"),
    costPaisa: formValue(formData, "cost"),
  };
}

export async function addJobItem(
  formData: FormData,
): Promise<ItemActionResult> {
  const user = await getCurrentUser();

  const parsed = jobItemSchema.safeParse(itemValues(formData));
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };
  const v = parsed.data;

  const locked = await lockedMessage(v.jobCardId);
  if (locked) return { ok: false, error: locked };

  const stockItemId =
    v.kind === "part" && v.partSource === "stock"
      ? (formValue(formData, "stockItemId") ?? "")
      : null;

  let costPaisa = v.costPaisa ?? null;

  if (stockItemId !== null) {
    if (!uuidSchema.safeParse(stockItemId).success) {
      return {
        ok: false,
        error: "Choose the item from the shelf list",
        fieldErrors: { stockItemId: "Choose an item" },
      };
    }
    const [shelf] = await db
      .select({ lastCostPaisa: stock_items.lastCostPaisa })
      .from(stock_items)
      .where(and(eq(stock_items.id, stockItemId), isNull(stock_items.deletedAt)))
      .limit(1);
    if (!shelf) return { ok: false, error: "That shelf item no longer exists" };

    // Employees never see shelf costs, so the margin is filled in here.
    if (!isAdminRole(user.role) || costPaisa === null) {
      costPaisa =
        shelf.lastCostPaisa === null ? null : Number(shelf.lastCostPaisa);
    }
  }

  const [last] = await db
    .select({ max: sql<number>`coalesce(max(${job_items.sortOrder}), -1)::int` })
    .from(job_items)
    .where(eq(job_items.jobCardId, v.jobCardId));

  // The line and its stock movement land together or not at all.
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(job_items)
      .values({
        jobCardId: v.jobCardId,
        kind: v.kind,
        description: v.description,
        partSource: v.kind === "part" ? v.partSource : null,
        vendor: v.kind === "part" ? (v.vendor ?? null) : null,
        stockItemId,
        qty: String(v.qty),
        unitPricePaisa: v.unitPricePaisa,
        costPaisa,
        discountPaisa: v.discountPaisa ?? 0,
        // Computed here and stored. The UI never sends this.
        lineTotalPaisa: lineTotalPaisa({
          qty: v.qty,
          unitPricePaisa: v.unitPricePaisa,
          discountPaisa: v.discountPaisa ?? 0,
        }),
        sortOrder: (last?.max ?? -1) + 1,
      })
      .returning({ id: job_items.id });

    // A market part never touches the shelf — keeping the two sources apart
    // is the whole point of part_source.
    if (inserted && stockItemId) {
      await consumeForJob(tx, {
        stockItemId,
        qty: v.qty,
        jobCardId: v.jobCardId,
        userId: user.id,
      });
    }

    return inserted;
  });

  if (!row) return { ok: false, error: "Could not add that line" };

  await touchJob(v.jobCardId);
  revalidatePath(`/jobs/${v.jobCardId}`);
  revalidatePath("/stock");
  return { ok: true, data: { id: row.id } };
}

export async function updateJobItem(
  formData: FormData,
): Promise<ItemActionResult> {
  const user = await getCurrentUser();

  const admin = isAdminRole(user.role);
  const raw = { ...itemValues(formData), id: formValue(formData, "id") };

  // An employee's edit form has no cost to send back, because they cannot
  // read it. Blank means "leave it as it was", or a market part would fail
  // validation and its margin would be lost.
  if (!admin && !raw.costPaisa?.trim() && uuidSchema.safeParse(raw.id).success) {
    const [saved] = await db
      .select({ costPaisa: job_items.costPaisa })
      .from(job_items)
      .where(eq(job_items.id, raw.id!))
      .limit(1);
    if (saved?.costPaisa != null) {
      raw.costPaisa = String(Number(saved.costPaisa) / 100);
    }
  }

  const parsed = updateJobItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };
  const v = parsed.data;

  const locked = await lockedMessage(v.jobCardId);
  if (locked) return { ok: false, error: locked };

  const [before] = await db
    .select({
      qty: job_items.qty,
      stockItemId: job_items.stockItemId,
      costPaisa: job_items.costPaisa,
    })
    .from(job_items)
    .where(and(eq(job_items.id, v.id), eq(job_items.jobCardId, v.jobCardId)))
    .limit(1);

  if (!before) return { ok: false, error: "That line item no longer exists" };

  await db.transaction(async (tx) => {
    await tx
      .update(job_items)
      .set({
        kind: v.kind,
        description: v.description,
        partSource: v.kind === "part" ? v.partSource : null,
        vendor: v.kind === "part" ? (v.vendor ?? null) : null,
        qty: String(v.qty),
        unitPricePaisa: v.unitPricePaisa,
        // A shelf part's cost comes from the shelf, not from an employee.
        costPaisa:
          !admin && before.stockItemId
            ? before.costPaisa
            : (v.costPaisa ?? null),
        discountPaisa: v.discountPaisa ?? 0,
        // Recomputed and rewritten on every edit.
        lineTotalPaisa: lineTotalPaisa({
          qty: v.qty,
          unitPricePaisa: v.unitPricePaisa,
          discountPaisa: v.discountPaisa ?? 0,
        }),
        updatedAt: new Date(),
      })
      .where(eq(job_items.id, v.id));

    // Changing a quantity writes the difference; the original movement is
    // never edited, so the ledger stays a record of what happened.
    if (before.stockItemId) {
      const delta = compensatingDelta(Number(before.qty), v.qty);
      if (delta !== null) {
        await adjustForJobLine(tx, {
          stockItemId: before.stockItemId,
          delta,
          jobCardId: v.jobCardId,
          userId: user.id,
        });
      }
    }
  });

  await touchJob(v.jobCardId);
  revalidatePath(`/jobs/${v.jobCardId}`);
  revalidatePath("/stock");
  return { ok: true, data: { id: v.id } };
}

export async function deleteJobItem(
  id: string,
  jobCardId: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();

  if (
    !uuidSchema.safeParse(id).success ||
    !uuidSchema.safeParse(jobCardId).success
  ) {
    return { ok: false, error: "That line item no longer exists" };
  }

  const locked = await lockedMessage(jobCardId);
  if (locked) return { ok: false, error: locked };

  const [line] = await db
    .select({ qty: job_items.qty, stockItemId: job_items.stockItemId })
    .from(job_items)
    .where(and(eq(job_items.id, id), eq(job_items.jobCardId, jobCardId)))
    .limit(1);

  if (!line) return { ok: false, error: "That line item no longer exists" };

  await db.transaction(async (tx) => {
    await tx.delete(job_items).where(eq(job_items.id, id));

    // The part goes back on the shelf as its own movement, not by unwinding
    // the one that took it off.
    if (line.stockItemId) {
      await returnToStock(tx, {
        stockItemId: line.stockItemId,
        qty: Number(line.qty),
        jobCardId,
        userId: user.id,
      });
    }
  });

  await touchJob(jobCardId);
  revalidatePath(`/jobs/${jobCardId}`);
  revalidatePath("/stock");
  return { ok: true, data: undefined };
}

export async function reorderJobItems(
  jobCardId: string,
  ids: string[],
): Promise<ActionResult> {
  await getCurrentUser();

  const parsed = reorderSchema.safeParse({ jobCardId, ids });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  await db.transaction(async (tx) => {
    for (const [index, id] of parsed.data.ids.entries()) {
      await tx
        .update(job_items)
        .set({ sortOrder: index, updatedAt: new Date() })
        .where(
          and(
            eq(job_items.id, id),
            eq(job_items.jobCardId, parsed.data.jobCardId),
          ),
        );
    }
  });

  revalidatePath(`/jobs/${jobCardId}`);
  return { ok: true, data: undefined };
}

/**
 * Delivered and cancelled cards are a record of what happened. The job page
 * already hides the controls; this holds for a stale tab or a direct request.
 */
async function lockedMessage(jobCardId: string): Promise<string | null> {
  const [job] = await db
    .select({ status: job_cards.status })
    .from(job_cards)
    .where(and(eq(job_cards.id, jobCardId), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return "That job card no longer exists";
  return job.status === "delivered" || job.status === "cancelled"
    ? "This job card is closed and can no longer be changed"
    : null;
}

async function touchJob(jobCardId: string) {
  await db
    .update(job_cards)
    .set({ updatedAt: new Date() })
    .where(eq(job_cards.id, jobCardId));
}

/* ── reads ───────────────────────────────────────────────────────────── */

const jobSummarySelect = {
  id: job_cards.id,
  jobNo: job_cards.jobNo,
  status: job_cards.status,
  complaint: job_cards.complaint,
  receivedAt: job_cards.receivedAt,
  promisedAt: job_cards.promisedAt,
  deliveredAt: job_cards.deliveredAt,
  assignedTo: job_cards.assignedTo,
  odometerKm: job_cards.odometerKm,
  vehicleId: vehicles.id,
  registration: vehicles.registration,
  make: vehicles.make,
  model: vehicles.model,
  customerId: customers.id,
  customerName: customers.name,
  customerPhone: customers.phone,
};

const itemAggregate = {
  itemCount: sql<number>`(
    select count(*)::int from ${job_items} i
    where i.job_card_id = ${job_cards}.id
  )`,
  totalPaisa: sql<number>`(
    select coalesce(sum(i.line_total_paisa), 0)::bigint from ${job_items} i
    where i.job_card_id = ${job_cards}.id
  )`,
};

export type JobSummary = {
  id: string;
  jobNo: string;
  status: JobStatus;
  complaint: string;
  receivedAt: Date;
  promisedAt: Date | null;
  deliveredAt: Date | null;
  assignedTo: string | null;
  odometerKm: number | null;
  vehicleId: string;
  registration: string;
  make: string;
  model: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  itemCount: number;
  /** Null for employees: totals across jobs add up to the revenue figures. */
  totalPaisa: number | null;
};

/** The board: active work only. */
/** Takes nothing: the board always shows every active card. */
export async function listActiveJobs(): Promise<JobSummary[]> {
  const user = await getCurrentUser();

  const rows = await db
    .select({ ...jobSummarySelect, ...itemAggregate })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .where(
      and(
        isNull(job_cards.deletedAt),
        inArray(job_cards.status, [...ACTIVE_JOB_STATUSES]),
      ),
    )
    .orderBy(asc(job_cards.receivedAt));

  return rows.map(normaliseSummary).map(forRole(user.role));
}

/** History: everything that has left the floor. */
export async function listFinishedJobs(limit = 100): Promise<JobSummary[]> {
  const user = await getCurrentUser();
  const rowCap = limitSchema.parse(limit);

  const rows = await db
    .select({ ...jobSummarySelect, ...itemAggregate })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .where(
      and(
        isNull(job_cards.deletedAt),
        inArray(job_cards.status, ["delivered", "cancelled"]),
      ),
    )
    .orderBy(desc(job_cards.receivedAt))
    .limit(rowCap);

  return rows.map(normaliseSummary).map(forRole(user.role));
}

/** Removes the money before a summary can reach an employee's browser. */
const forRole = (role: unknown) => (summary: JobSummary): JobSummary =>
  isAdminRole(role) ? summary : { ...summary, totalPaisa: null };

function normaliseSummary(r: Record<string, unknown>): JobSummary {
  return {
    ...(r as JobSummary),
    itemCount: Number(r.itemCount ?? 0),
    totalPaisa: Number(r.totalPaisa ?? 0),
  };
}

export async function getJobCard(id: string) {
  const user = await getCurrentUser();

  const [row] = await db
    .select({
      job: job_cards,
      vehicle: {
        id: vehicles.id,
        registration: vehicles.registration,
        make: vehicles.make,
        model: vehicles.model,
        year: vehicles.year,
      },
      customer: {
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
      },
    })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .where(and(eq(job_cards.id, id), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!row) return null;

  const items = await db
    .select()
    .from(job_items)
    .where(eq(job_items.jobCardId, id))
    .orderBy(asc(job_items.sortOrder), asc(job_items.createdAt));

  // Stripped here, not in the page: anything a server component passes down
  // ends up in the browser's payload even if it is never rendered.
  return {
    ...row,
    items: isAdminRole(user.role)
      ? items
      : items.map((item) => ({ ...item, costPaisa: null })),
  };
}

/** The last odometer reading for a vehicle, to prefill the next job card. */
export async function lastOdometer(vehicleId: string): Promise<number | null> {
  await getCurrentUser();
  if (!uuidSchema.safeParse(vehicleId).success) return null;

  const [row] = await db
    .select({ km: job_cards.odometerKm })
    .from(job_cards)
    .where(
      and(
        eq(job_cards.vehicleId, vehicleId),
        isNull(job_cards.deletedAt),
        sql`${job_cards.odometerKm} is not null`,
      ),
    )
    .orderBy(desc(job_cards.receivedAt))
    .limit(1);

  return row?.km ?? null;
}

export type HistoryEntry = JobSummary & {
  items: { description: string; kind: string }[];
};

/**
 * Everything ever done to this car, newest first. Job cards stay attached to
 * whoever owned the vehicle at the time, so selling it does not rewrite the
 * past.
 */
export async function getVehicleHistory(vehicleId: string): Promise<{
  entries: HistoryEntry[];
  visitCount: number;
  totalSpendPaisa: number | null;
}> {
  const user = await getCurrentUser();
  const admin = isAdminRole(user.role);

  const rows = await db
    .select({ ...jobSummarySelect, ...itemAggregate })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .where(
      and(eq(job_cards.vehicleId, vehicleId), isNull(job_cards.deletedAt)),
    )
    .orderBy(desc(job_cards.receivedAt));

  const summaries = rows.map(normaliseSummary);
  if (summaries.length === 0) {
    return { entries: [], visitCount: 0, totalSpendPaisa: admin ? 0 : null };
  }

  const allItems = await db
    .select({
      jobCardId: job_items.jobCardId,
      description: job_items.description,
      kind: job_items.kind,
      sortOrder: job_items.sortOrder,
    })
    .from(job_items)
    .where(
      inArray(
        job_items.jobCardId,
        summaries.map((s) => s.id),
      ),
    )
    .orderBy(asc(job_items.sortOrder));

  const byJob = new Map<string, { description: string; kind: string }[]>();
  for (const item of allItems) {
    const list = byJob.get(item.jobCardId) ?? [];
    list.push({ description: item.description, kind: item.kind });
    byJob.set(item.jobCardId, list);
  }

  return {
    entries: summaries.map((s) => ({
      ...forRole(user.role)(s),
      items: byJob.get(s.id) ?? [],
    })),
    visitCount: summaries.length,
    // Cancelled work was never done, so it is not spend.
    totalSpendPaisa: admin
      ? summaries
          .filter((s) => s.status !== "cancelled")
          .reduce((sum, s) => sum + (s.totalPaisa ?? 0), 0)
      : null,
  };
}

/**
 * Autocomplete for the line-item row. The same twenty labour descriptions
 * recur constantly, so suggest from what has actually been typed.
 */
export async function suggestItemDescriptions(
  kind: string,
  query: string,
): Promise<string[]> {
  await getCurrentUser();

  const q = queryTextSchema.parse(query);
  if (q.length < 2) return [];

  const rows = await db
    .selectDistinct({ description: job_items.description })
    .from(job_items)
    .where(
      and(
        kind === "labour" || kind === "part"
          ? eq(job_items.kind, kind)
          : undefined,
        sql`${job_items.description} ilike ${"%" + q + "%"}`,
      ),
    )
    .orderBy(asc(job_items.description))
    .limit(8);

  return rows.map((r) => r.description);
}

/** Vendor autocomplete for market parts. */
export async function suggestVendors(query: string): Promise<string[]> {
  await getCurrentUser();

  const q = queryTextSchema.parse(query);
  if (q.length < 2) return [];

  const rows = await db
    .selectDistinct({ vendor: job_items.vendor })
    .from(job_items)
    .where(sql`${job_items.vendor} ilike ${"%" + q + "%"}`)
    .limit(8);

  return rows.map((r) => r.vendor).filter((v): v is string => Boolean(v));
}
