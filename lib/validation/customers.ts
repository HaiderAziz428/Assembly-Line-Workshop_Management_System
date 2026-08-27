import { z } from "zod";

import { normalisePhone } from "@/lib/phone";
import { nameSchema, optionalTextSchema, phoneSchema, uuidSchema } from "./common";

/** An optional second number: "" becomes undefined, anything else must be real. */
const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(phoneSchema.optional());

export const customerFormSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  altPhone: optionalPhoneSchema,
  address: optionalTextSchema,
  notes: optionalTextSchema,
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;

export const updateCustomerSchema = customerFormSchema.extend({
  id: uuidSchema,
});

/**
 * The raw phone as typed is kept for display alongside the normalised form.
 * Zod's transform gives us the normalised value, so the raw one is read from
 * the form separately.
 */
export function rawAndNormalisedPhone(raw: FormDataEntryValue | null) {
  const value = typeof raw === "string" ? raw.trim() : "";
  return { raw: value, normalised: normalisePhone(value) };
}
