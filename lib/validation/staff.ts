import { z } from "zod";

import { uuidSchema } from "./common";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

/** bcrypt ignores everything past 72 bytes, so longer would be a false promise. */
const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use 72 characters or fewer")
  .refine((v) => v.trim() === v, "Password cannot start or end with a space");

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(1, "Enter their name").max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const resetPasswordSchema = z.object({
  id: uuidSchema,
  password: passwordSchema,
});

export const setEmployeeActiveSchema = z.object({
  id: uuidSchema,
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});
