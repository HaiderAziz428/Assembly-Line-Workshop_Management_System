import { z } from "zod";

import { PAYMENT_METHODS } from "@/lib/db/schema";
import { moneySchema, optionalTextSchema, uuidSchema } from "./common";

const optionalMoneySchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(moneySchema.optional());

export const createInvoiceSchema = z.object({
  jobCardId: uuidSchema,
  discountPaisa: optionalMoneySchema,
  /** Off by default. Most small workshops do not charge sales tax. */
  taxPercent: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? 0 : Number(v)))
    .pipe(
      z
        .number()
        .min(0, "Tax cannot be negative")
        .max(100, "Tax cannot exceed 100%"),
    ),
  notes: optionalTextSchema,
});

export const voidInvoiceSchema = z.object({
  invoiceId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(3, "Give a reason for voiding this invoice")
    .max(500),
});

export const recordPaymentSchema = z.object({
  invoiceId: uuidSchema,
  amountPaisa: moneySchema,
  method: z.enum(PAYMENT_METHODS, { error: "Choose how it was paid" }),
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
  reference: optionalTextSchema,
  note: optionalTextSchema,
});

export type CreateInvoiceValues = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentValues = z.infer<typeof recordPaymentSchema>;
