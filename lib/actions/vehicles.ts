"use server";

import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { queryTextSchema } from "@/lib/validation/queries";
import { pkDateKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { customers, vehicleOwnerHistory, vehicles } from "@/lib/db/schema";
import { normaliseReg } from "@/lib/phone";
import type { ActionResult } from "@/lib/actions/customers";
import {
  transferOwnerSchema,
  updateVehicleSchema,
  vehicleFormSchema,
} from "@/lib/validation/vehicles";

export type DuplicateVehicle = { id: string; registration: string };

export type VehicleActionResult = ActionResult<{ id: string }> & {
  duplicate?: DuplicateVehicle;
};

function formValues(formData: FormData) {
  return {
    registration: formData.get("registration"),
    customerId: formData.get("customerId"),
    make: formData.get("make"),
    model: formData.get("model"),
    year: formData.get("year") ?? undefined,
    colour: formData.get("colour") ?? undefined,
    chassisNo: formData.get("chassisNo") ?? undefined,
    engineNo: formData.get("engineNo") ?? undefined,
    fuelType: formData.get("fuelType") ?? undefined,
    notes: formData.get("notes") ?? undefined,
  };
}

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return {
    error: error.issues[0]?.message ?? "Check the form",
    fieldErrors,
  };
}

export async function findVehicleByRegistration(
  raw: string,
  excludeId?: string,
): Promise<DuplicateVehicle | null> {
  await getCurrentUser();

  const normalised = normaliseReg(queryTextSchema.parse(raw));
  if (normalised.length < 3) return null;

  const [row] = await db
    .select({ id: vehicles.id, registration: vehicles.registration })
    .from(vehicles)
    .where(
      and(
        isNull(vehicles.deletedAt),
        eq(vehicles.registrationNormalised, normalised),
        excludeId ? ne(vehicles.id, excludeId) : undefined,
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function createVehicle(
  formData: FormData,
): Promise<VehicleActionResult> {
  await getCurrentUser();

  const parsed = vehicleFormSchema.safeParse(formValues(formData));
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const rawReg = String(formData.get("registration") ?? "").trim();

  const duplicate = await findVehicleByRegistration(rawReg);
  if (duplicate) {
    const message = "That registration is already on another vehicle";
    return {
      ok: false,
      error: message,
      fieldErrors: { registration: message },
      duplicate,
    };
  }

  // The owner must exist and be live — a vehicle without an owner is a
  // record nobody can be billed for.
  const owner = await liveCustomer(parsed.data.customerId);
  if (!owner) {
    return {
      ok: false,
      error: "Choose an owner for this vehicle",
      fieldErrors: { customerId: "Choose an owner" },
    };
  }

  const today = pkDateKey();

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(vehicles)
      .values({
        registration: rawReg,
        registrationNormalised: parsed.data.registration,
        customerId: parsed.data.customerId,
        make: parsed.data.make,
        model: parsed.data.model,
        year: parsed.data.year ?? null,
        colour: parsed.data.colour ?? null,
        chassisNo: parsed.data.chassisNo ?? null,
        engineNo: parsed.data.engineNo ?? null,
        fuelType: parsed.data.fuelType ?? null,
        notes: parsed.data.notes ?? null,
      })
      .returning({ id: vehicles.id });

    if (!row) throw new Error("insert failed");

    // Ownership history starts the day the car enters the system.
    await tx.insert(vehicleOwnerHistory).values({
      vehicleId: row.id,
      customerId: parsed.data.customerId,
      fromDate: today,
    });

    return row.id;
  });

  revalidatePath("/customers");
  revalidatePath(`/customers/${parsed.data.customerId}`);
  return { ok: true, data: { id } };
}

export async function updateVehicle(
  formData: FormData,
): Promise<VehicleActionResult> {
  await getCurrentUser();

  const parsed = updateVehicleSchema.safeParse({
    ...formValues(formData),
    id: formData.get("id"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const rawReg = String(formData.get("registration") ?? "").trim();

  const duplicate = await findVehicleByRegistration(rawReg, parsed.data.id);
  if (duplicate) {
    const message = "That registration is already on another vehicle";
    return {
      ok: false,
      error: message,
      fieldErrors: { registration: message },
      duplicate,
    };
  }

  // Edit does not change the owner — that is what transfer is for, because
  // it has to write history.
  await db
    .update(vehicles)
    .set({
      registration: rawReg,
      registrationNormalised: parsed.data.registration,
      make: parsed.data.make,
      model: parsed.data.model,
      year: parsed.data.year ?? null,
      colour: parsed.data.colour ?? null,
      chassisNo: parsed.data.chassisNo ?? null,
      engineNo: parsed.data.engineNo ?? null,
      fuelType: parsed.data.fuelType ?? null,
      notes: parsed.data.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(vehicles.id, parsed.data.id), isNull(vehicles.deletedAt)));

  revalidatePath(`/vehicles/${parsed.data.id}`);
  return { ok: true, data: { id: parsed.data.id } };
}

export async function softDeleteVehicle(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  const [row] = await db
    .select({ customerId: vehicles.customerId })
    .from(vehicles)
    .where(eq(vehicles.id, id))
    .limit(1);

  await db
    .update(vehicles)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(vehicles.id, id), isNull(vehicles.deletedAt)));

  revalidatePath(`/vehicles/${id}`);
  if (row) revalidatePath(`/customers/${row.customerId}`);
  return { ok: true, data: undefined };
}

/**
 * Used cars change hands regularly here. Three writes, one transaction:
 * close the open history row, open a new one, move the current owner.
 *
 * Past job cards are never reassigned — they belong to the person who paid.
 */
export async function transferVehicleOwner(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser();

  const parsed = transferOwnerSchema.safeParse({
    vehicleId: formData.get("vehicleId"),
    customerId: formData.get("customerId"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { vehicleId, customerId } = parsed.data;

  const [vehicle] = await db
    .select({ id: vehicles.id, customerId: vehicles.customerId })
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), isNull(vehicles.deletedAt)))
    .limit(1);

  if (!vehicle) return { ok: false, error: "That vehicle no longer exists" };

  if (vehicle.customerId === customerId) {
    return { ok: false, error: "That customer already owns this vehicle" };
  }

  const newOwner = await liveCustomer(customerId);
  if (!newOwner) {
    return {
      ok: false,
      error: "Choose the new owner",
      fieldErrors: { customerId: "Choose the new owner" },
    };
  }

  const today = pkDateKey();
  const previousOwnerId = vehicle.customerId;

  await db.transaction(async (tx) => {
    await tx
      .update(vehicleOwnerHistory)
      .set({ toDate: today })
      .where(
        and(
          eq(vehicleOwnerHistory.vehicleId, vehicleId),
          isNull(vehicleOwnerHistory.toDate),
        ),
      );

    await tx.insert(vehicleOwnerHistory).values({
      vehicleId,
      customerId,
      fromDate: today,
    });

    await tx
      .update(vehicles)
      .set({ customerId, updatedAt: new Date() })
      .where(eq(vehicles.id, vehicleId));
  });

  revalidatePath(`/vehicles/${vehicleId}`);
  revalidatePath(`/customers/${customerId}`);
  revalidatePath(`/customers/${previousOwnerId}`);
  return { ok: true, data: { id: vehicleId } };
}

/* ── reads ───────────────────────────────────────────────────────────── */

async function liveCustomer(id: string) {
  const [row] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function getVehicle(id: string) {
  await getCurrentUser();

  const [row] = await db
    .select({
      vehicle: vehicles,
      owner: {
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
      },
    })
    .from(vehicles)
    .innerJoin(customers, eq(vehicles.customerId, customers.id))
    .where(and(eq(vehicles.id, id), isNull(vehicles.deletedAt)))
    .limit(1);

  if (!row) return null;

  const history = await db
    .select({
      id: vehicleOwnerHistory.id,
      fromDate: vehicleOwnerHistory.fromDate,
      toDate: vehicleOwnerHistory.toDate,
      customerId: customers.id,
      customerName: customers.name,
      customerPhone: customers.phone,
    })
    .from(vehicleOwnerHistory)
    .innerJoin(customers, eq(vehicleOwnerHistory.customerId, customers.id))
    .where(eq(vehicleOwnerHistory.vehicleId, id))
    .orderBy(desc(vehicleOwnerHistory.fromDate), asc(vehicleOwnerHistory.createdAt));

  return { ...row, history };
}

/**
 * Autocomplete values come from what has actually been entered, never a fixed
 * list — a hardcoded dropdown of car models will be wrong and will rot.
 */
/** Takes nothing: every make on record, for the datalist. */
export async function listMakes(): Promise<string[]> {
  await getCurrentUser();

  const rows = await db
    .selectDistinct({ make: vehicles.make })
    .from(vehicles)
    .where(isNull(vehicles.deletedAt))
    .orderBy(asc(vehicles.make));

  return rows.map((r) => r.make).filter(Boolean);
}

export async function listModels(make?: string): Promise<string[]> {
  await getCurrentUser();
  const wanted = queryTextSchema.parse(make ?? "");

  const rows = await db
    .selectDistinct({ model: vehicles.model })
    .from(vehicles)
    .where(
      and(
        isNull(vehicles.deletedAt),
        wanted ? sql`lower(${vehicles.make}) = lower(${wanted})` : undefined,
      ),
    )
    .orderBy(asc(vehicles.model));

  return rows.map((r) => r.model).filter(Boolean);
}
