import { z } from "zod";

import { ITEM_KINDS, JOB_STATUSES, PART_SOURCES } from "@/lib/db/schema";
import { moneySchema, optionalTextSchema, uuidSchema } from "./common";

/** Odometer is required at intake: Phase 6 reminders need it and it cannot
 *  be recovered afterwards. */
const odometerSchema = z
  .union([z.string(), z.number()])
  .transform((v) => (v === "" || v === undefined ? NaN : Number(v)))
  .pipe(
    z
      .number({ error: "Odometer reading is required" })
      .int("Odometer must be a whole number")
      .min(0, "Odometer cannot be negative")
      .max(2_000_000, "That odometer reading looks wrong"),
  );

const optionalDateSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(
    z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), "That is not a valid date")
      .transform((v) => new Date(v))
      .optional(),
  );

export const createJobCardSchema = z.object({
  vehicleId: uuidSchema,
  complaint: z
    .string()
    .trim()
    .min(1, "Describe what the customer reported")
    .max(2000),
  odometerKm: odometerSchema,
  promisedAt: optionalDateSchema,
  assignedTo: optionalTextSchema,
  diagnosis: optionalTextSchema,
  notes: optionalTextSchema,
});

export const updateJobCardSchema = z.object({
  id: uuidSchema,
  complaint: z.string().trim().min(1, "Complaint is required").max(2000),
  diagnosis: optionalTextSchema,
  odometerKm: odometerSchema,
  promisedAt: optionalDateSchema,
  assignedTo: optionalTextSchema,
  notes: optionalTextSchema,
});

export const changeStatusSchema = z.object({
  id: uuidSchema,
  status: z.enum(JOB_STATUSES),
  /** Required when cancelling; appended to notes. */
  reason: optionalTextSchema,
});

/**
 * Quantities carry two decimals — half an hour of labour, 2.5 litres of oil.
 */
const qtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => (v === "" || v === undefined ? NaN : Number(v)))
  .pipe(
    z
      .number({ error: "Quantity is required" })
      .positive("Quantity must be greater than zero")
      .max(100000, "That quantity looks wrong"),
  )
  .transform((n) => Math.round(n * 100) / 100);

const optionalMoneySchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(moneySchema.optional());

const baseItem = {
  jobCardId: uuidSchema,
  description: z
    .string()
    .trim()
    .min(1, "Describe the work or the part")
    .max(300),
  qty: qtySchema,
  unitPricePaisa: moneySchema,
  discountPaisa: optionalMoneySchema,
  costPaisa: optionalMoneySchema,
};

/**
 * A part must declare where it came from; labour must not. The two shapes
 * share a row but not their rules, so the schema is a discriminated union
 * rather than a pile of optional fields.
 */
export const jobItemSchema = z.discriminatedUnion("kind", [
  z.object({
    ...baseItem,
    kind: z.literal(ITEM_KINDS[0]),
    partSource: z.undefined().or(z.literal("")).transform(() => undefined),
    vendor: z.undefined().or(z.literal("")).transform(() => undefined),
  }),
  z.object({
    ...baseItem,
    kind: z.literal(ITEM_KINDS[1]),
    partSource: z.enum(PART_SOURCES, {
      error: "Choose Stock or Market",
    }),
    vendor: optionalTextSchema,
  }),
]);

export const updateJobItemSchema = z.union([
  jobItemSchema.options[0].extend({ id: uuidSchema }),
  jobItemSchema.options[1].extend({ id: uuidSchema }),
]);

export const reorderSchema = z.object({
  jobCardId: uuidSchema,
  ids: z.array(uuidSchema).min(1),
});

export type CreateJobCardValues = z.infer<typeof createJobCardSchema>;
export type JobItemValues = z.infer<typeof jobItemSchema>;
