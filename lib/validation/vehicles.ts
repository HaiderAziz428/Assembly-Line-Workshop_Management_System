import { z } from "zod";

import { FUEL_TYPES } from "@/lib/db/schema";
import { normaliseReg } from "@/lib/phone";
import {
  nameSchema,
  optionalTextSchema,
  regSchema,
  uuidSchema,
} from "./common";

const currentYear = new Date().getFullYear();

const optionalYearSchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : Number(v)))
  .pipe(
    z
      .number()
      .int()
      .min(1950, "That year looks wrong")
      .max(currentYear + 1, "That year is in the future")
      .optional(),
  );

const optionalFuelSchema = z
  .string()
  .optional()
  .transform((v) => (v === "" || v === undefined ? undefined : v))
  .pipe(z.enum(FUEL_TYPES).optional());

export const vehicleFormSchema = z.object({
  registration: regSchema,
  customerId: uuidSchema,
  make: nameSchema,
  model: nameSchema,
  year: optionalYearSchema,
  colour: optionalTextSchema,
  chassisNo: optionalTextSchema,
  engineNo: optionalTextSchema,
  fuelType: optionalFuelSchema,
  notes: optionalTextSchema,
});

export type VehicleFormValues = z.infer<typeof vehicleFormSchema>;

export const updateVehicleSchema = vehicleFormSchema.extend({ id: uuidSchema });

export const transferOwnerSchema = z.object({
  vehicleId: uuidSchema,
  customerId: uuidSchema,
});

export function rawAndNormalisedReg(raw: FormDataEntryValue | null) {
  const value = typeof raw === "string" ? raw.trim() : "";
  return { raw: value, normalised: normaliseReg(value) };
}
