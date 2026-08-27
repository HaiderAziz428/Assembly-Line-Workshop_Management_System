import { z } from "zod";

import { INVOICE_STATUSES } from "@/lib/db/schema";
import { isDayKey } from "@/lib/periods";

/**
 * Schemas for the read-only Server Actions.
 *
 * These felt like they did not need validating — they only select. But
 * every export of a "use server" module is a public HTTP endpoint, not a
 * function the UI happens to call, and TypeScript's types are gone by the
 * time the request arrives. A caller can POST a ten-megabyte string to
 * `search`, or a Date far outside any calendar to a report.
 *
 * So: everything that crosses the boundary is bounded here. The writes
 * have always had their own schemas; this closes the reads.
 */

/** Anything typed into a search or autocomplete box. */
export const queryTextSchema = z
  .string()
  .max(200, "That search is too long")
  .catch("")
  .transform((v) => v.trim());

/** A row cap a caller is allowed to ask for. */
export const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(500)
  // A nonsense limit becomes the default rather than an error: these are
  // read paths, and a broken query string should not blank the screen.
  .catch(100);

export const optionalIdSchema = z.uuid().nullish().catch(null);

/** A yyyy-MM-dd calendar day in Asia/Karachi. */
export const dayKeySchema = z.string().refine(isDayKey, "Not a calendar day");

/**
 * A resolved reporting period, as it crosses the wire.
 *
 * `from` and `to` are day keys, not Dates: a Date that has been through
 * JSON is a string anyway, and the queries want the calendar day.
 */
export const periodSchema = z.object({
  key: z.string().max(20),
  label: z.string().max(80),
  from: dayKeySchema,
  to: dayKeySchema,
});

/** Date range filters that still arrive as Dates from a Server Component. */
export const dateRangeSchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
  })
  .refine(
    (r) => r.from <= r.to,
    "The start of the range must not be after the end",
  );

export const invoiceFilterSchema = z
  .object({
    status: z.enum([...INVOICE_STATUSES, "outstanding"]).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .optional();

/** A page number from a query string. */
export const pageSchema = z.coerce.number().int().min(1).max(10_000).catch(1);

export const basisSchema = z.enum(["collected", "invoiced"]).catch("collected");

/** Kept in step with PeriodKey in lib/periods.ts. */
export const periodKeySchema = z
  .enum([
    "today",
    "yesterday",
    "week",
    "last_week",
    "month",
    "last_month",
    "year",
    "custom",
  ])
  .catch("month");

/** The custom from/to a caller may attach to a period key. */
export const customRangeSchema = z
  .object({
    from: z.string().max(10).optional(),
    to: z.string().max(10).optional(),
  })
  .catch({});

/** The month-and-category filter behind the expenses list. */
export const expenseFilterSchema = z.object({
  from: dayKeySchema,
  to: dayKeySchema,
  category: z.string().max(40).optional(),
});
