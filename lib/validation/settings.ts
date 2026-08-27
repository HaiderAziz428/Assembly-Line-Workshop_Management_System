import { z } from "zod";

import { REMINDER_TYPES } from "@/lib/db/schema";
import { percentToBp } from "@/lib/settings";

/** The workshop's own identity, as it prints on every invoice. */
export const workshopSettingsSchema = z.object({
  workshopName: z.string().trim().min(1, "The workshop needs a name").max(80),
  workshopTrade: z.string().trim().max(80).optional(),
  workshopAddress: z
    .string()
    .trim()
    .min(1, "Customers need an address to find you")
    .max(200),
  workshopPhone: z
    .string()
    .trim()
    .min(1, "A phone number is required")
    .max(40),
});

export const invoiceSettingsSchema = z.object({
  /**
   * Letters, digits and dashes only, and no trailing separator — this is
   * concatenated straight into a document number.
   */
  invoicePrefix: z
    .string()
    .trim()
    .min(1, "A prefix is required")
    .max(8, "Keep the prefix short")
    .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only")
    .transform((v) => v.toUpperCase()),
  /** Typed as a percent by a human, stored as basis points. */
  defaultTaxBp: z
    .string()
    .trim()
    .transform((v) => (v === "" ? "0" : v))
    .refine((v) => percentToBp(v) !== null, "Enter a percent between 0 and 100")
    .transform((v) => percentToBp(v)!),
  invoiceFooter: z.string().trim().max(300).optional(),
});

/**
 * A category the workshop has added or renamed. The slug is carried through
 * unchanged on an existing category and generated on a new one, because a
 * slug that follows its label would orphan every expense already filed
 * under the old spelling.
 */
export const expenseCategorySchema = z.object({
  slug: z.string().trim().max(40).optional(),
  label: z.string().trim().min(1, "A category needs a name").max(40),
});

export const expenseCategoriesSchema = z
  .array(expenseCategorySchema)
  .min(1, "Keep at least one category")
  .max(30, "That is more categories than anyone will use")
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    for (const row of rows) {
      const key = row.label.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: `"${row.label}" is listed twice`,
        });
      }
      seen.add(key);
    }
  });

export const reminderRuleSchema = z
  .object({
    id: z.uuid().optional(),
    /** Matched against line item descriptions, so a word not a sentence. */
    matchText: z
      .string()
      .trim()
      .min(2, "Give at least two characters to match on")
      .max(40)
      .transform((v) => v.toLowerCase()),
    label: z.string().trim().min(1, "What is the customer being reminded of?").max(80),
    type: z.enum(REMINDER_TYPES),
    intervalKm: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v)))
      .refine(
        (v) => v === null || (Number.isInteger(v) && v > 0 && v <= 500_000),
        "Enter a distance in kilometres",
      ),
    intervalMonths: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v)))
      .refine(
        (v) => v === null || (Number.isInteger(v) && v > 0 && v <= 120),
        "Enter a number of months, up to 120",
      ),
    active: z.enum(["yes", "no"]).default("yes"),
  })
  .refine(
    (r) => r.intervalKm !== null || r.intervalMonths !== null,
    {
      message: "A rule needs a distance, a duration, or both",
      path: ["intervalKm"],
    },
  );

/**
 * Changing the shared login's password.
 *
 * The current password is required even though the user is already signed
 * in: a session left open on the counter PC should not be enough to lock
 * the owner out of their own system.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(200)
      .refine((v) => v.trim() === v, "Password cannot start or end with a space"),
    confirmPassword: z.string().min(1, "Type the new password again"),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "The two new passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "The new password is the same as the current one",
    path: ["newPassword"],
  });
