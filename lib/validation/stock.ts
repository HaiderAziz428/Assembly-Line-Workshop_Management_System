import { z } from "zod";

import { STOCK_CATEGORIES, STOCK_UNITS } from "@/lib/db/schema";
import { moneySchema, nameSchema, optionalTextSchema, uuidSchema } from "./common";

/** Quantities carry two decimals — 2.5 litres, half a set. */
const qtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => (v === "" || v === undefined ? NaN : Number(v)))
  .pipe(
    z
      .number({ error: "Quantity is required" })
      .min(0, "Quantity cannot be negative")
      .max(100000, "That quantity looks wrong"),
  )
  .transform((n) => Math.round(n * 100) / 100);

/** An adjustment may set any level, including a negative one. */
const signedQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => (v === "" || v === undefined ? NaN : Number(v)))
  .pipe(
    z
      .number({ error: "Quantity is required" })
      .min(-100000)
      .max(100000, "That quantity looks wrong"),
  )
  .transform((n) => Math.round(n * 100) / 100);

const positiveQtySchema = qtySchema.pipe(
  z.number().positive("Quantity must be more than zero"),
);

const optionalCategory = z
  .string()
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(z.enum(STOCK_CATEGORIES).optional());

export const stockItemSchema = z.object({
  name: nameSchema,
  category: optionalCategory,
  unit: z.enum(STOCK_UNITS).default("pc"),
  reorderLevel: qtySchema,
  salePricePaisa: moneySchema,
  notes: optionalTextSchema,
});

export const updateStockItemSchema = stockItemSchema.extend({
  id: uuidSchema,
});

export const restockSchema = z.object({
  itemId: uuidSchema,
  qty: positiveQtySchema,
  unitCostPaisa: moneySchema,
  vendor: optionalTextSchema,
  receivedAt: z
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
    ),
  note: optionalTextSchema,
});

export const adjustSchema = z.object({
  itemId: uuidSchema,
  newQty: signedQtySchema,
  /** An adjustment without a reason is how a count becomes unexplainable. */
  note: z
    .string()
    .trim()
    .min(3, "Say why the count is being changed")
    .max(500),
});

export const promoteSchema = z.object({
  jobItemId: uuidSchema,
  reorderLevel: qtySchema.optional(),
  category: optionalCategory,
  unit: z.enum(STOCK_UNITS).default("pc"),
});

export type StockItemValues = z.infer<typeof stockItemSchema>;
export type RestockValues = z.infer<typeof restockSchema>;
