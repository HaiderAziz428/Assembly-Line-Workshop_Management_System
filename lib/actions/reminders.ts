"use server";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/actions/customers";
import { getCurrentUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import {
  customers,
  job_cards,
  job_items,
  REMINDER_TYPES,
  reminders,
  vehicles,
  type ReminderType,
} from "@/lib/db/schema";
import { addDays, isDayKey, todayPK, type DayKey } from "@/lib/periods";
import {
  bucketFor,
  SNOOZE_DAYS,
  suggestReminders,
  type ReminderBucket,
} from "@/lib/reminders";
import { getActiveReminderRules } from "@/lib/settings-db";
import { optionalTextSchema, uuidSchema } from "@/lib/validation/common";

/* ── validation ──────────────────────────────────────────────────────── */

const odometerSchema = z
  .union([z.string(), z.number(), z.null()])
  .transform((v) => {
    if (v === null) return null;
    const s = String(v).trim().replace(/,/g, "");
    return s === "" ? null : Number(s);
  })
  .refine(
    (v) => v === null || (Number.isInteger(v) && v > 0 && v <= 2_000_000),
    "Enter an odometer reading in kilometres",
  );

const reminderSchema = z
  .object({
    vehicleId: uuidSchema,
    type: z.enum(REMINDER_TYPES).default("service"),
    label: z.string().trim().min(1, "What is the reminder for?").max(80),
    dueDate: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || isDayKey(v), "Pick a date"),
    dueOdometer: odometerSchema,
    note: optionalTextSchema,
  })
  // The same rule the database enforces, stated here so the person gets a
  // sentence rather than a constraint violation.
  .refine((r) => r.dueDate !== null || r.dueOdometer !== null, {
    message: "Give a date, an odometer reading, or both",
    path: ["dueDate"],
  });

/** What the delivery dialog is allowed to send back. */
const confirmSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(80),
      type: z.enum(REMINDER_TYPES),
      dueDate: z
        .string()
        .nullable()
        .refine((v) => v === null || isDayKey(v), "Pick a date"),
      dueOdometer: z
        .number()
        .int()
        .positive()
        .max(2_000_000)
        .nullable(),
    }),
  )
  .max(20, "That is more reminders than a job can raise");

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

function invalidate() {
  revalidatePath("/reminders");
  revalidatePath("/dashboard");
}

/* ── generating them on delivery ─────────────────────────────────────── */

export type SuggestedReminder = {
  label: string;
  type: ReminderType;
  dueDate: DayKey | null;
  dueOdometer: number | null;
};

/**
 * What delivering this job card suggests reminding the customer about.
 *
 * This only reads. Nothing is written until the user confirms — the
 * mechanic knows whether this particular car needs an earlier check, and a
 * list that fills itself silently is a list nobody trusts or reads.
 */
export async function suggestRemindersForJob(
  jobCardId: string,
): Promise<SuggestedReminder[]> {
  await getCurrentUser();

  const [job] = await db
    .select({
      id: job_cards.id,
      vehicleId: job_cards.vehicleId,
      odometerKm: job_cards.odometerKm,
      deliveredAt: job_cards.deliveredAt,
    })
    .from(job_cards)
    .where(and(eq(job_cards.id, jobCardId), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return [];

  const [items, rules] = await Promise.all([
    db
      .select({ description: job_items.description })
      .from(job_items)
      .where(eq(job_items.jobCardId, jobCardId)),
    getActiveReminderRules(),
  ]);

  const existing = await db
    .select({ label: reminders.label })
    .from(reminders)
    .where(
      and(
        eq(reminders.vehicleId, job.vehicleId),
        isNull(reminders.completedAt),
        isNull(reminders.dismissedAt),
        isNull(reminders.deletedAt),
      ),
    );
  const open = new Set(existing.map((r) => r.label.toLowerCase()));

  return suggestReminders({
    descriptions: items.map((i) => i.description),
    rules: rules.map((r) => ({
      id: r.id,
      matchText: r.matchText,
      label: r.label,
      type: r.type,
      intervalKm: r.intervalKm,
      intervalMonths: r.intervalMonths,
    })),
    deliveredOn: todayPK(job.deliveredAt ?? undefined),
    odometerKm: job.odometerKm,
  })
    // Offering an oil change to a car that already has an open one just
    // trains the user to ignore the confirmation step.
    .filter((s) => !open.has(s.label.toLowerCase()));
}

/**
 * Create the reminders the user ticked on the delivery screen.
 *
 * Takes the suggestions back rather than re-deriving them: the user may
 * have edited a date, and re-running the rules would silently discard that.
 */
export async function confirmReminders(
  jobCardId: string,
  chosen: SuggestedReminder[],
): Promise<ActionResult<{ created: number }>> {
  await getCurrentUser();

  /*
   * The chosen rows come back from the browser, where the user may have
   * edited a date or a reading. They are inserted, so they are validated
   * here like any other write — the dialog is a convenience, not a gate.
   */
  const validated = confirmSchema.safeParse(chosen);
  if (!validated.success) {
    return { ok: false, ...issues(validated.error) };
  }
  if (validated.data.length === 0) return { ok: true, data: { created: 0 } };

  const [job] = await db
    .select({
      vehicleId: job_cards.vehicleId,
      customerId: job_cards.customerId,
    })
    .from(job_cards)
    .where(and(eq(job_cards.id, jobCardId), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return { ok: false, error: "That job card no longer exists" };

  const rows = validated.data
    .filter((c) => c.dueDate !== null || c.dueOdometer !== null)
    .slice(0, 20)
    .map((c) => ({
      vehicleId: job.vehicleId,
      customerId: job.customerId,
      type: c.type,
      label: c.label.slice(0, 80),
      dueDate: c.dueDate,
      dueOdometer: c.dueOdometer,
      sourceJobId: jobCardId,
    }));

  if (rows.length === 0) return { ok: true, data: { created: 0 } };

  await db.insert(reminders).values(rows);

  invalidate();
  return { ok: true, data: { created: rows.length } };
}

/* ── by hand, from the vehicle page ──────────────────────────────────── */

export async function createReminder(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser();

  const parsed = reminderSchema.safeParse({
    vehicleId: value(formData, "vehicleId"),
    type: value(formData, "type") ?? "service",
    label: value(formData, "label"),
    dueDate: value(formData, "dueDate") ?? "",
    dueOdometer: value(formData, "dueOdometer") ?? "",
    note: value(formData, "note"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  // The owner is copied from the vehicle at creation, like a job card does,
  // so a reminder raised today still names this owner if the car is sold.
  const [vehicle] = await db
    .select({ customerId: vehicles.customerId })
    .from(vehicles)
    .where(and(eq(vehicles.id, parsed.data.vehicleId), isNull(vehicles.deletedAt)))
    .limit(1);

  if (!vehicle) return { ok: false, error: "That vehicle no longer exists" };

  const [row] = await db
    .insert(reminders)
    .values({
      vehicleId: parsed.data.vehicleId,
      customerId: vehicle.customerId,
      type: parsed.data.type,
      label: parsed.data.label,
      dueDate: parsed.data.dueDate,
      dueOdometer: parsed.data.dueOdometer,
      note: parsed.data.note ?? null,
    })
    .returning({ id: reminders.id });

  if (!row) return { ok: false, error: "Could not save that reminder" };

  invalidate();
  revalidatePath(`/vehicles/${parsed.data.vehicleId}`);
  return { ok: true, data: { id: row.id } };
}

/* ── acting on one ───────────────────────────────────────────────────── */

export async function completeReminder(id: string): Promise<ActionResult> {
  await getCurrentUser();

  await db
    .update(reminders)
    .set({ completedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(reminders.id, id), isNull(reminders.deletedAt)));

  invalidate();
  return { ok: true, data: undefined };
}

export async function dismissReminder(id: string): Promise<ActionResult> {
  await getCurrentUser();

  await db
    .update(reminders)
    .set({ dismissedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(reminders.id, id), isNull(reminders.deletedAt)));

  invalidate();
  return { ok: true, data: undefined };
}

/**
 * Push the date out 30 days and leave the odometer target alone.
 *
 * A snoozed reminder whose distance has already been reached comes back
 * immediately, which is correct: the customer is overdue on kilometres and
 * the calendar has nothing to say about it.
 */
export async function snoozeReminder(id: string): Promise<ActionResult> {
  await getCurrentUser();

  const [row] = await db
    .select({ dueDate: reminders.dueDate })
    .from(reminders)
    .where(and(eq(reminders.id, id), isNull(reminders.deletedAt)))
    .limit(1);

  if (!row) return { ok: false, error: "That reminder no longer exists" };

  // Snoozing from today, not from the old date: a reminder six months
  // overdue should go quiet for a month, not stay overdue.
  const from = row.dueDate && row.dueDate > todayPK() ? row.dueDate : todayPK();

  await db
    .update(reminders)
    .set({ dueDate: addDays(from, SNOOZE_DAYS), updatedAt: new Date() })
    .where(eq(reminders.id, id));

  invalidate();
  return { ok: true, data: undefined };
}

/* ── reading the list ────────────────────────────────────────────────── */

export type ReminderRow = {
  id: string;
  label: string;
  type: ReminderType;
  dueDate: DayKey | null;
  dueOdometer: number | null;
  note: string | null;
  vehicleId: string;
  registration: string;
  make: string | null;
  model: string | null;
  latestOdometerKm: number | null;
  customerId: string;
  customerName: string;
  customerPhone: string;
  bucket: ReminderBucket;
};

/**
 * Every open reminder, with the vehicle's latest odometer reading beside
 * it so the due calculation has something to compare against.
 *
 * The reading is the highest recorded on any job card for that car, not the
 * most recent: odometers are typed by hand and a slip of a digit should not
 * make a car appear to have travelled backwards.
 */
/** Beyond this the page stops being a worklist and becomes a database dump. */
const REMINDER_LIST_LIMIT = 1000;

export async function listReminders(): Promise<{
  overdue: ReminderRow[];
  due: ReminderRow[];
  upcoming: ReminderRow[];
  /** True when there are more open reminders than the page fetched. */
  truncated: boolean;
}> {
  await getCurrentUser();

  const latestOdometer = sql<number | null>`(
    select max(j.odometer_km) from ${job_cards} j
    where j.vehicle_id = ${vehicles}.id and j.deleted_at is null
  )`;

  const rows = await db
    .select({
      id: reminders.id,
      label: reminders.label,
      type: reminders.type,
      dueDate: reminders.dueDate,
      dueOdometer: reminders.dueOdometer,
      note: reminders.note,
      vehicleId: vehicles.id,
      registration: vehicles.registration,
      make: vehicles.make,
      model: vehicles.model,
      latestOdometerKm: latestOdometer,
      customerId: customers.id,
      customerName: customers.name,
      customerPhone: customers.phone,
    })
    .from(reminders)
    .innerJoin(vehicles, eq(reminders.vehicleId, vehicles.id))
    .innerJoin(customers, eq(reminders.customerId, customers.id))
    .where(
      and(
        isNull(reminders.completedAt),
        isNull(reminders.dismissedAt),
        isNull(reminders.deletedAt),
      ),
    )
    /*
     * Written as one fragment, not asc(sql`… nulls last`): the helper
     * appends its own "asc" AFTER the fragment, which yields
     * "due_date nulls last asc" and is a syntax error.
     *
     * Nulls last so an odometer-only reminder does not sort above an
     * overdue dated one.
     */
    .orderBy(
      sql`${reminders.dueDate} asc nulls last`,
      desc(reminders.createdAt),
    )
    .limit(REMINDER_LIST_LIMIT);

  const today = todayPK();
  const grouped: Record<ReminderBucket, ReminderRow[]> = {
    overdue: [],
    due: [],
    upcoming: [],
  };

  for (const row of rows) {
    const latestOdometerKm =
      row.latestOdometerKm === null ? null : Number(row.latestOdometerKm);

    const bucket = bucketFor(
      { dueDate: row.dueDate, dueOdometer: row.dueOdometer },
      { today, latestOdometerKm },
    );

    grouped[bucket].push({ ...row, latestOdometerKm, bucket });
  }

  /*
   * Say so rather than silently dropping the tail. Sorted soonest-first, a
   * cap eats the Upcoming group before anything else — so a workshop with a
   * long backlog would see that section quietly vanish and have no way to
   * know why.
   */
  return { ...grouped, truncated: rows.length === REMINDER_LIST_LIMIT };
}

/** The dashboard card: how many need contacting now. */
export async function countRemindersDue(): Promise<number> {
  await getCurrentUser();
  const { overdue, due } = await listReminders();
  return overdue.length + due.length;
}

/** Open reminders for one car, for the vehicle page. */
export async function listRemindersForVehicle(
  vehicleId: string,
): Promise<ReminderRow[]> {
  await getCurrentUser();
  if (!uuidSchema.safeParse(vehicleId).success) return [];
  const { overdue, due, upcoming } = await listReminders();
  return [...overdue, ...due, ...upcoming].filter(
    (r) => r.vehicleId === vehicleId,
  );
}
