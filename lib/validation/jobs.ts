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
 * share a row but not their rules, so this is a discriminated union rather
 * than a pile of optional fields.
 *
 * Labour carries no source and no vendor. `.optional()` matters: zod treats a
 * missing key differently from a key whose value is undefined, and the form
 * sends one while a programmatic caller sends the other.
 */
const labourItem = z.object({
  ...baseItem,
  kind: z.literal(ITEM_KINDS[0]),
  partSource: z
    .undefined()
    .or(z.literal(""))
    .optional()
    .transform(() => undefined),
  vendor: z
    .undefined()
    .or(z.literal(""))
    .optional()
    .transform(() => undefined),
});

const partItem = z.object({
  ...baseItem,
  kind: z.literal(ITEM_KINDS[1]),
  partSource: z.enum(PART_SOURCES, { error: "Choose Stock or Market" }),
  vendor: optionalTextSchema,
});

/**
 * Phase 4: a market part must say which shop and what was paid.
 *
 * Neither can be reconstructed afterwards — nobody remembers in March what a
 * bearing cost in August — and without a cost the margin silently reads high.
 * A stock part takes both from the shelf item instead, so this applies only
 * to `market`.
 *
 * Applied after the union rather than to the member, so the object schemas
 * stay plain objects that `.extend()` still works on.
 */
function requireMarketDetails(
  v: { kind: string; partSource?: string; vendor?: string; costPaisa?: number },
  ctx: z.RefinementCtx,
) {
  if (v.kind !== "part" || v.partSource !== "market") return;

  if (!v.vendor?.trim()) {
    ctx.addIssue({
      code: "custom",
      message: "Which shop was it bought from?",
      path: ["vendor"],
    });
  }
  if (v.costPaisa === undefined) {
    ctx.addIssue({
      code: "custom",
      message: "What did the part cost?",
      path: ["costPaisa"],
    });
  }
}

export const jobItemSchema = z
  .discriminatedUnion("kind", [labourItem, partItem])
  .superRefine(requireMarketDetails);

export const updateJobItemSchema = z
  .discriminatedUnion("kind", [
    labourItem.extend({ id: uuidSchema }),
    partItem.extend({ id: uuidSchema }),
  ])
  .superRefine(requireMarketDetails);

export const reorderSchema = z.object({
  jobCardId: uuidSchema,
  ids: z.array(uuidSchema).min(1),
});

export type CreateJobCardValues = z.infer<typeof createJobCardSchema>;
export type JobItemValues = z.infer<typeof jobItemSchema>;
