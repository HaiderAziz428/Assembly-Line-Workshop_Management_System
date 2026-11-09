"use server";

import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/actions/customers";
import { ADMIN_ROLES, DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { dateRangeSchema, invoiceFilterSchema } from "@/lib/validation/queries";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings-db";
import {
  customers,
  invoice_lines,
  invoices,
  job_cards,
  job_items,
  payments,
  vehicles,
  type InvoiceStatus,
} from "@/lib/db/schema";
import {
  balancePaisa,
  deriveStatus,
  formatInvoiceNo,
  generatePublicToken,
  invoiceTotals,
  paymentRefusal,
} from "@/lib/invoices";
import {
  createInvoiceSchema,
  recordPaymentSchema,
  voidInvoiceSchema,
} from "@/lib/validation/invoices";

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

export type InvoiceActionResult = ActionResult<{
  id: string;
  invoiceNo?: string;
}>;

/* ── issuing ─────────────────────────────────────────────────────────── */

/**
 * Turns a finished job card into a permanent document.
 *
 * Everything is copied, not joined: if the customer changes their number
 * next year, this invoice must still show the number that was on it. The
 * lines are copied out of job_items for the same reason — editing the job
 * card afterwards must not alter a document already in someone's hand.
 */
export async function createInvoiceFromJob(
  formData: FormData,
): Promise<InvoiceActionResult> {
  await getCurrentUser();

  const parsed = createInvoiceSchema.safeParse({
    jobCardId: value(formData, "jobCardId"),
    discountPaisa: value(formData, "discount"),
    taxPercent: value(formData, "taxPercent"),
    notes: value(formData, "notes"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { jobCardId, discountPaisa, taxPercent, notes } = parsed.data;

  const [job] = await db
    .select({
      job: job_cards,
      customer: {
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
      },
      vehicle: {
        id: vehicles.id,
        registration: vehicles.registration,
        make: vehicles.make,
        model: vehicles.model,
        year: vehicles.year,
      },
    })
    .from(job_cards)
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .where(and(eq(job_cards.id, jobCardId), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return { ok: false, error: "That job card no longer exists" };

  if (job.job.status !== "ready" && job.job.status !== "delivered") {
    return {
      ok: false,
      error: "Finish the work first — invoice from a job that is ready or delivered.",
    };
  }

  const [existing] = await db
    .select({ id: invoices.id, invoiceNo: invoices.invoiceNo, voidedAt: invoices.voidedAt })
    .from(invoices)
    .where(eq(invoices.jobCardId, jobCardId))
    .limit(1);

  // One invoice per job card. A replacement needs the first voided.
  if (existing && !existing.voidedAt) {
    return {
      ok: false,
      error: `${existing.invoiceNo} has already been issued for this job card. Void it before issuing another.`,
    };
  }

  const items = await db
    .select()
    .from(job_items)
    .where(eq(job_items.jobCardId, jobCardId))
    .orderBy(asc(job_items.sortOrder), asc(job_items.createdAt));

  if (items.length === 0) {
    return { ok: false, error: "This job card has no line items to invoice" };
  }

  const totals = invoiceTotals({
    lineTotalsPaisa: items.map((i) => i.lineTotalPaisa),
    discountPaisa: discountPaisa ?? 0,
    taxPercent,
  });

  const year = new Date().getFullYear();
  // The document-number prefix is a setting; existing invoices keep theirs.
  const { invoicePrefix } = await getSettings();
  const vehicleDesc = [job.vehicle.make, job.vehicle.model, job.vehicle.year]
    .filter(Boolean)
    .join(" ");

  try {
    const created = await db.transaction(async (tx) => {
      const seqRow = await tx.execute<{ v: string }>(
        sql`select nextval('invoice_no_seq') as v`,
      );
      const invoiceNo = formatInvoiceNo(
        year,
        Number(seqRow[0]?.v ?? 0),
        invoicePrefix,
      );

      const [invoice] = await tx
        .insert(invoices)
        .values({
          invoiceNo,
          jobCardId,
          customerId: job.customer.id,
          vehicleId: job.vehicle.id,
          // Snapshots — the truth of this document from here on.
          customerName: job.customer.name,
          customerPhone: job.customer.phone,
          vehicleReg: job.vehicle.registration,
          vehicleDesc,
          odometerKm: job.job.odometerKm,
          subtotalPaisa: totals.subtotalPaisa,
          discountPaisa: totals.discountPaisa,
          taxPaisa: totals.taxPaisa,
          totalPaisa: totals.totalPaisa,
          status: deriveStatus({ totalPaisa: totals.totalPaisa, paidPaisa: 0 }),
          publicToken: generatePublicToken(),
          notes: notes ?? null,
        })
        .returning({ id: invoices.id, invoiceNo: invoices.invoiceNo });

      if (!invoice) throw new Error("invoice insert failed");

      await tx.insert(invoice_lines).values(
        items.map((i, index) => ({
          invoiceId: invoice.id,
          kind: i.kind,
          description: i.description,
          qty: i.qty,
          unitPricePaisa: i.unitPricePaisa,
          discountPaisa: i.discountPaisa,
          lineTotalPaisa: i.lineTotalPaisa,
          sortOrder: i.sortOrder ?? index,
        })),
      );

      return invoice;
    });

    revalidatePath("/invoices");
    revalidatePath(`/jobs/${jobCardId}`);
    revalidatePath(`/customers/${job.customer.id}`);
    return { ok: true, data: created };
  } catch (err) {
    // The unique index is the real guard against a double-click.
    if (String(err).includes("invoices_job_card_unique")) {
      return {
        ok: false,
        error: "An invoice already exists for this job card.",
      };
    }
    return { ok: false, error: "Could not issue the invoice" };
  }
}

/**
 * Voiding keeps the number consumed and the document visible. Hiding it
 * would make the numbering look tampered with.
 */
export async function voidInvoice(
  formData: FormData,
): Promise<InvoiceActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  const parsed = voidInvoiceSchema.safeParse({
    invoiceId: value(formData, "invoiceId"),
    reason: value(formData, "reason"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [invoice] = await db
    .select({
      id: invoices.id,
      voidedAt: invoices.voidedAt,
      customerId: invoices.customerId,
      jobCardId: invoices.jobCardId,
    })
    .from(invoices)
    .where(eq(invoices.id, parsed.data.invoiceId))
    .limit(1);

  if (!invoice) return { ok: false, error: "That invoice no longer exists" };
  if (invoice.voidedAt) return { ok: false, error: "This invoice is already void" };

  await db
    .update(invoices)
    .set({
      voidedAt: new Date(),
      voidReason: parsed.data.reason,
      status: "void",
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, invoice.id));

  revalidatePath("/invoices");
  revalidatePath(`/invoices/${invoice.id}`);
  revalidatePath(`/jobs/${invoice.jobCardId}`);
  revalidatePath(`/customers/${invoice.customerId}`);
  return { ok: true, data: { id: invoice.id } };
}

/* ── payments ────────────────────────────────────────────────────────── */

/**
 * Appends a payment and recomputes the derived status in the same
 * transaction. Status is never typed by a user.
 */
export async function recordPayment(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser();

  const parsed = recordPaymentSchema.safeParse({
    invoiceId: value(formData, "invoiceId"),
    amountPaisa: value(formData, "amount"),
    method: value(formData, "method"),
    receivedAt: value(formData, "receivedAt"),
    reference: value(formData, "reference"),
    note: value(formData, "note"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { invoiceId, amountPaisa, method, receivedAt, reference, note } =
    parsed.data;

  try {
    const result = await db.transaction(async (tx) => {
      // Lock the invoice so two tills cannot both think there is room.
      const locked = await tx.execute<{
        id: string;
        total_paisa: string;
        voided_at: Date | null;
      }>(sql`
        select id, total_paisa, voided_at from invoices
        where id = ${invoiceId}::uuid
        for update
      `);
      const invoice = locked[0];
      if (!invoice) return { ok: false as const, error: "That invoice no longer exists" };

      const paidRows = await tx.execute<{ paid: string }>(sql`
        select coalesce(sum(amount_paisa), 0)::bigint as paid
        from payments where invoice_id = ${invoiceId}::uuid
      `);

      const totalPaisa = Number(invoice.total_paisa);
      const paidPaisa = Number(paidRows[0]?.paid ?? 0);
      const balance = balancePaisa({
        totalPaisa,
        paidPaisa,
        voidedAt: invoice.voided_at,
      });

      const refusal = paymentRefusal({
        amountPaisa,
        balancePaisa: balance,
        voided: Boolean(invoice.voided_at),
      });
      if (refusal) {
        return { ok: false as const, error: refusal, fieldErrors: { amount: refusal } };
      }

      const [row] = await tx
        .insert(payments)
        .values({
          invoiceId,
          amountPaisa,
          method,
          receivedAt: receivedAt ?? new Date(),
          reference: reference ?? null,
          note: note ?? null,
        })
        .returning({ id: payments.id });

      const nextStatus: InvoiceStatus = deriveStatus({
        totalPaisa,
        paidPaisa: paidPaisa + amountPaisa,
        voidedAt: invoice.voided_at,
      });

      await tx
        .update(invoices)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(invoices.id, invoiceId));

      return { ok: true as const, data: { id: row!.id } };
    });

    if (result.ok) {
      revalidatePath("/invoices");
      revalidatePath(`/invoices/${invoiceId}`);
    }
    return result;
  } catch {
    return { ok: false, error: "Could not record that payment" };
  }
}

/* ── reads ───────────────────────────────────────────────────────────── */

const paidExpr = sql<number>`(
  select coalesce(sum(p.amount_paisa), 0)::bigint
  from ${payments} p where p.invoice_id = ${invoices}.id
)`;

export type InvoiceSummary = {
  id: string;
  invoiceNo: string;
  status: InvoiceStatus;
  issuedAt: Date;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleReg: string;
  vehicleDesc: string;
  totalPaisa: number;
  paidPaisa: number;
  voidedAt: Date | null;
};

const summarySelect = {
  id: invoices.id,
  invoiceNo: invoices.invoiceNo,
  status: invoices.status,
  issuedAt: invoices.issuedAt,
  customerId: invoices.customerId,
  customerName: invoices.customerName,
  customerPhone: invoices.customerPhone,
  vehicleReg: invoices.vehicleReg,
  vehicleDesc: invoices.vehicleDesc,
  totalPaisa: invoices.totalPaisa,
  voidedAt: invoices.voidedAt,
  paidPaisa: paidExpr,
};

const normalise = (r: Record<string, unknown>): InvoiceSummary => ({
  ...(r as InvoiceSummary),
  totalPaisa: Number(r.totalPaisa ?? 0),
  paidPaisa: Number(r.paidPaisa ?? 0),
});

/**
 * The receivables list. Unpaid and partial first, oldest first — this is
 * what the owner opens on a slow afternoon, and the oldest debt is the one
 * that needs the phone call.
 */
export async function listInvoices(filter?: {
  status?: InvoiceStatus | "outstanding";
  from?: Date;
  to?: Date;
}): Promise<InvoiceSummary[]> {
  await requireUser(ADMIN_ROLES);
  const f = invoiceFilterSchema.parse(filter);

  const where = [];
  if (f?.status === "outstanding") {
    where.push(inArray(invoices.status, ["unpaid", "partial"]));
  } else if (f?.status) {
    where.push(eq(invoices.status, f.status));
  }
  // gte/lte run the Date through the column type mapper; a raw sql``
  // fragment does not, and postgres-js then rejects the Date outright.
  if (f?.from) where.push(gte(invoices.issuedAt, f.from));
  if (f?.to) where.push(lte(invoices.issuedAt, f.to));

  const rows = await db
    .select(summarySelect)
    .from(invoices)
    .where(where.length ? and(...where) : undefined)
    .orderBy(
      // Outstanding work floats to the top, oldest of it first.
      sql`case when ${invoices.status} in ('unpaid','partial') then 0 else 1 end`,
      sql`case when ${invoices.status} in ('unpaid','partial') then ${invoices.issuedAt} end asc nulls last`,
      desc(invoices.issuedAt),
    )
    .limit(300);

  return rows.map(normalise);
}

export async function getInvoice(id: string) {
  await getCurrentUser();
  return loadInvoice(eq(invoices.id, id));
}

/** The public link's only credential is the token, so it is the lookup key. */
export async function getInvoiceByToken(token: string) {
  return loadInvoice(eq(invoices.publicToken, token));
}

async function loadInvoice(condition: ReturnType<typeof eq>) {
  const [row] = await db
    .select({ invoice: invoices, paidPaisa: paidExpr })
    .from(invoices)
    .where(condition)
    .limit(1);

  if (!row) return null;

  const [lines, ledger] = await Promise.all([
    db
      .select()
      .from(invoice_lines)
      .where(eq(invoice_lines.invoiceId, row.invoice.id))
      .orderBy(asc(invoice_lines.sortOrder)),
    db
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, row.invoice.id))
      .orderBy(asc(payments.receivedAt), asc(payments.createdAt)),
  ]);

  const paidPaisa = Number(row.paidPaisa ?? 0);

  return {
    invoice: row.invoice,
    lines,
    payments: ledger,
    paidPaisa,
    balancePaisa: balancePaisa({
      totalPaisa: row.invoice.totalPaisa,
      paidPaisa,
      voidedAt: row.invoice.voidedAt,
    }),
  };
}

/** Header figures for the receivables screen. */
export async function getReceivables(range?: { from: Date; to: Date }) {
  await requireUser(ADMIN_ROLES);
  const window = range ? dateRangeSchema.parse(range) : undefined;

  const [outstanding] = await db
    .select({
      count: sql<number>`count(*)::int`,
      totalPaisa: sql<number>`coalesce(sum(${invoices.totalPaisa}), 0)::bigint`,
      paidPaisa: sql<number>`coalesce(sum(${paidExpr}), 0)::bigint`,
    })
    .from(invoices)
    .where(inArray(invoices.status, ["unpaid", "partial"]));

  const collected = window
    ? await db
        .select({
          totalPaisa: sql<number>`coalesce(sum(${payments.amountPaisa}), 0)::bigint`,
        })
        .from(payments)
        .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
        .where(
          and(
            isNull(invoices.voidedAt),
            gte(payments.receivedAt, window.from),
            lte(payments.receivedAt, window.to),
          ),
        )
    : [];

  const issued = window
    ? await db
        .select({ count: sql<number>`count(*)::int` })
        .from(invoices)
        .where(
          and(
            gte(invoices.issuedAt, window.from),
            lte(invoices.issuedAt, window.to),
          ),
        )
    : [];

  return {
    outstandingPaisa:
      Number(outstanding?.totalPaisa ?? 0) - Number(outstanding?.paidPaisa ?? 0),
    outstandingCount: Number(outstanding?.count ?? 0),
    collectedPaisa: Number(collected[0]?.totalPaisa ?? 0),
    issuedCount: Number(issued[0]?.count ?? 0),
  };
}

/** What a single customer owes, and on which invoices. */
export async function getCustomerBalance(customerId: string) {
  await getCurrentUser();

  const rows = await db
    .select(summarySelect)
    .from(invoices)
    .where(
      and(
        eq(invoices.customerId, customerId),
        inArray(invoices.status, ["unpaid", "partial"]),
      ),
    )
    .orderBy(asc(invoices.issuedAt));

  const unpaid = rows.map(normalise);
  return {
    unpaid,
    outstandingPaisa: unpaid.reduce(
      (sum, i) => sum + (i.totalPaisa - i.paidPaisa),
      0,
    ),
  };
}

/** Does this job card already have a live invoice? Drives the job screen. */
export async function invoiceForJob(jobCardId: string) {
  await getCurrentUser();

  const [row] = await db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      status: invoices.status,
      voidedAt: invoices.voidedAt,
    })
    .from(invoices)
    .where(eq(invoices.jobCardId, jobCardId))
    .limit(1);

  return row ?? null;
}
