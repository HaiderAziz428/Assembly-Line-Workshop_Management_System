"use server";

import { and, count, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { classifyQuery, escapeLike } from "@/lib/search";
import { pageSchema, queryTextSchema } from "@/lib/validation/queries";
import { db } from "@/lib/db";
import { customers, job_cards, vehicles } from "@/lib/db/schema";
import { CUSTOMERS_PER_PAGE } from "@/lib/constants";
import { normalisePhone } from "@/lib/phone";
import {
  customerFormSchema,
  updateCustomerSchema,
} from "@/lib/validation/customers";

/**
 * Every action: getCurrentUser() first, Zod second, then act. Results are
 * typed — a raw database error never reaches the UI.
 */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** A duplicate is not an error to shout about — it is a record to link to. */
export type DuplicateCustomer = { id: string; name: string; phone: string };

function formValues(formData: FormData) {
  return {
    name: formData.get("name"),
    phone: formData.get("phone"),
    altPhone: formData.get("altPhone") ?? undefined,
    address: formData.get("address") ?? undefined,
    notes: formData.get("notes") ?? undefined,
  };
}

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return {
    error: error.issues[0]?.message ?? "Check the form",
    fieldErrors,
  };
}

/**
 * Looks for a live customer already holding this number. Called on blur of
 * the phone field and again inside create — duplicate customers are how
 * vehicle history quietly fragments.
 */
export async function findCustomerByPhone(
  rawPhone: string,
  excludeId?: string,
): Promise<DuplicateCustomer | null> {
  await getCurrentUser();

  const normalised = normalisePhone(queryTextSchema.parse(rawPhone));
  if (normalised.length < 7) return null;

  const [row] = await db
    .select({ id: customers.id, name: customers.name, phone: customers.phone })
    .from(customers)
    .where(
      and(
        isNull(customers.deletedAt),
        eq(customers.phoneNormalised, normalised),
        excludeId ? ne(customers.id, excludeId) : undefined,
      ),
    )
    .limit(1);

  return row ?? null;
}

export type CustomerActionResult = ActionResult<{ id: string }> & {
  duplicate?: DuplicateCustomer;
};

export async function createCustomer(
  formData: FormData,
): Promise<CustomerActionResult> {
  await getCurrentUser();

  const parsed = customerFormSchema.safeParse(formValues(formData));
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const rawPhone = String(formData.get("phone") ?? "").trim();
  const rawAltPhone = String(formData.get("altPhone") ?? "").trim();

  const duplicate = await findCustomerByPhone(rawPhone);
  if (duplicate) {
    const message = `${duplicate.name} already has this number`;
    return {
      ok: false,
      error: message,
      fieldErrors: { phone: message },
      duplicate,
    };
  }

  const [row] = await db
    .insert(customers)
    .values({
      name: parsed.data.name,
      phone: rawPhone,
      phoneNormalised: parsed.data.phone,
      altPhone: rawAltPhone || null,
      altPhoneNormalised: parsed.data.altPhone ?? null,
      address: parsed.data.address ?? null,
      notes: parsed.data.notes ?? null,
    })
    .returning({ id: customers.id });

  if (!row) return { ok: false, error: "Could not save the customer" };

  revalidatePath("/customers");
  return { ok: true, data: { id: row.id } };
}

export async function updateCustomer(
  formData: FormData,
): Promise<CustomerActionResult> {
  await getCurrentUser();

  const parsed = updateCustomerSchema.safeParse({
    ...formValues(formData),
    id: formData.get("id"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const rawPhone = String(formData.get("phone") ?? "").trim();
  const rawAltPhone = String(formData.get("altPhone") ?? "").trim();

  const duplicate = await findCustomerByPhone(rawPhone, parsed.data.id);
  if (duplicate) {
    const message = `${duplicate.name} already has this number`;
    return {
      ok: false,
      error: message,
      fieldErrors: { phone: message },
      duplicate,
    };
  }

  await db
    .update(customers)
    .set({
      name: parsed.data.name,
      phone: rawPhone,
      phoneNormalised: parsed.data.phone,
      altPhone: rawAltPhone || null,
      altPhoneNormalised: parsed.data.altPhone ?? null,
      address: parsed.data.address ?? null,
      notes: parsed.data.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(customers.id, parsed.data.id), isNull(customers.deletedAt)));

  revalidatePath("/customers");
  revalidatePath(`/customers/${parsed.data.id}`);
  return { ok: true, data: { id: parsed.data.id } };
}

/**
 * Soft delete. The vehicles stay in the database — a record deleted by
 * accident must not take the car's whole history with it.
 */
export async function softDeleteCustomer(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  await db
    .update(customers)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(customers.id, id), isNull(customers.deletedAt)));

  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  return { ok: true, data: undefined };
}

/* ── reads ───────────────────────────────────────────────────────────── */

export type CustomerListRow = {
  id: string;
  name: string;
  phone: string;
  vehicleCount: number;
  updatedAt: Date;
};

/**
 * Correlated count of a customer's live vehicles.
 *
 * The outer column MUST be written as `${customers}.id`, not
 * `${customers.id}`. Drizzle renders the latter as a bare `"id"`, which the
 * subquery resolves against `vehicles` — comparing a vehicle to its own id
 * and silently returning 0 for everyone.
 */
const vehicleCountExpr = sql<number>`(
  select count(*)::int from ${vehicles} v
  where v.customer_id = ${customers}.id and v.deleted_at is null
)`;

export async function listCustomers(page = 1): Promise<{
  rows: CustomerListRow[];
  total: number;
  page: number;
  pageCount: number;
}> {
  await getCurrentUser();

  const current = pageSchema.parse(page);
  const offset = (current - 1) * CUSTOMERS_PER_PAGE;

  const [rows, totals] = await Promise.all([
    db
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        updatedAt: customers.updatedAt,
        vehicleCount: vehicleCountExpr,
      })
      .from(customers)
      .where(isNull(customers.deletedAt))
      .orderBy(desc(customers.updatedAt))
      .limit(CUSTOMERS_PER_PAGE)
      .offset(offset),
    db.select({ n: count() }).from(customers).where(isNull(customers.deletedAt)),
  ]);

  const total = totals[0]?.n ?? 0;
  return {
    rows,
    total,
    page: current,
    pageCount: Math.max(1, Math.ceil(total / CUSTOMERS_PER_PAGE)),
  };
}

export async function getCustomer(id: string) {
  const user = await getCurrentUser();

  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
    .limit(1);

  if (!customer) return null;

  const ownedVehicles = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.customerId, id), isNull(vehicles.deletedAt)))
    .orderBy(desc(vehicles.updatedAt));

  // Job cards stay with whoever brought the car in, so this is their work
  // even if they have since sold the vehicle.
  const recentJobs = await db
    .select({
      id: job_cards.id,
      jobNo: job_cards.jobNo,
      status: job_cards.status,
      receivedAt: job_cards.receivedAt,
      complaint: job_cards.complaint,
      registration: vehicles.registration,
      totalPaisa: sql<number>`(
        select coalesce(sum(i.line_total_paisa), 0)::bigint
        from job_items i where i.job_card_id = ${job_cards}.id
      )`,
    })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .where(and(eq(job_cards.customerId, id), isNull(job_cards.deletedAt)))
    .orderBy(desc(job_cards.receivedAt))
    .limit(10);

  return {
    customer,
    vehicles: ownedVehicles,
    recentJobs: recentJobs.map((j) => ({
      ...j,
      totalPaisa: isAdminRole(user.role) ? Number(j.totalPaisa) : null,
    })),
  };
}

/** For the vehicle form's owner picker. */
export async function searchCustomersForPicker(query: string) {
  await getCurrentUser();

  const q = queryTextSchema.parse(query);
  if (q.length < 2) return [];

  const { phoneFragment } = classifyQuery(q);
  const nameLike = `%${escapeLike(q)}%`;

  return db
    .select({ id: customers.id, name: customers.name, phone: customers.phone })
    .from(customers)
    .where(
      and(
        isNull(customers.deletedAt),
        sql`(
          ${customers.name} ilike ${nameLike}
          or (${phoneFragment} <> '' and ${customers.phoneNormalised} like ${"%" + phoneFragment + "%"})
          or similarity(${customers.name}, ${q}) > 0.2
        )`,
      ),
    )
    .orderBy(sql`similarity(${customers.name}, ${q}) desc`)
    .limit(10);
}
