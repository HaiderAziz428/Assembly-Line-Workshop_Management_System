import { z } from "zod";

import { toPaisa } from "@/lib/money";
import { isValidPKMobile, normalisePhone, normaliseReg } from "@/lib/phone";

/**
 * Shared Zod primitives. Imported by both the form and the Server Action —
 * the client check is a convenience, the server one is the real gate.
 */

/** Accepts anything a person types; outputs the normalised "923224188020". */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required")
  .refine(isValidPKMobile, "Enter a Pakistani mobile number, e.g. 0322-4188020")
  .transform(normalisePhone);

/** Accepts "mna 1234"; outputs "MNA1234". */
export const regSchema = z
  .string()
  .trim()
  .min(1, "Registration is required")
  .transform(normaliseReg)
  .refine((v) => v.length >= 3 && v.length <= 12, "That registration looks wrong")
  .refine((v) => /^[A-Z0-9]+$/.test(v), "Registration must be letters and numbers");

/**
 * Accepts a user-typed amount like "1,250.50" and outputs paisa as an integer.
 * Negatives are rejected — a phase that needs them declares its own schema.
 */
export const moneySchema = z
  .union([z.string(), z.number()])
  .superRefine((raw, ctx) => {
    const cleaned =
      typeof raw === "number"
        ? String(raw)
        : raw.trim().replace(/^(Rs\.?|PKR|₨)\s*/iu, "").replace(/,/g, "");

    if (cleaned === "") {
      ctx.addIssue({ code: "custom", message: "Amount is required" });
      return;
    }
    const n = Number(cleaned);
    if (!Number.isFinite(n)) {
      ctx.addIssue({ code: "custom", message: "Enter a valid amount" });
      return;
    }
    if (n < 0) {
      ctx.addIssue({ code: "custom", message: "Amount cannot be negative" });
    }
  })
  .transform((raw) => toPaisa(typeof raw === "number" ? raw : raw));

/** A trimmed, non-empty display string. */
export const nameSchema = z
  .string()
  .trim()
  .min(1, "This field is required")
  .max(120, "That is too long");

/** Optional free text: "" becomes undefined so it stores as NULL. */
export const optionalTextSchema = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((v) => (v === "" ? undefined : v));

export const uuidSchema = z.uuid("Not a valid id");
