import { relations, sql } from "drizzle-orm";
import {
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Phases 0–1. Domain tables arrive with the phase that owns them — do not
 * create a table ahead of its phase.
 *
 * Conventions that apply to every table here:
 *   - uuid pk defaulting to gen_random_uuid()
 *   - created_at / updated_at timestamptz not null default now()
 *   - deleted_at for soft delete; filter it out in every query
 *   - a normalised column beside every phone and registration, written on
 *     write and never computed on read
 */

/* ── users (Phase 0) ─────────────────────────────────────────────────── */

/** 'owner' | 'advisor' | 'mechanic' — stored as text, not a pg enum, so
 *  adding a role later is a data change rather than a migration.
 *  Nothing checks this column yet; that is deliberate. */
export const USER_ROLES = ["owner", "advisor", "mechanic"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const users = pgTable(
  "users",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    role: text("role").$type<UserRole>().notNull().default("owner"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

/* ── customers (Phase 1) ─────────────────────────────────────────────── */

export const customers = pgTable(
  "customers",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /** As typed, for display. */
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    /** For lookup and uniqueness. See README convention 3. */
    phoneNormalised: text("phone_normalised").notNull(),
    altPhone: text("alt_phone"),
    altPhoneNormalised: text("alt_phone_normalised"),
    address: text("address"),
    notes: text("notes"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // The partial unique index (WHERE deleted_at IS NULL) and the trigram
    // index are added by hand in the migration — drizzle-kit cannot express
    // either. This plain index still helps exact lookups.
    index("customers_phone_normalised_idx").on(table.phoneNormalised),
    index("customers_alt_phone_normalised_idx").on(table.altPhoneNormalised),
  ],
);

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;

/* ── vehicles (Phase 1) ──────────────────────────────────────────────── */

export const FUEL_TYPES = ["petrol", "diesel", "cng", "hybrid"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    registration: text("registration").notNull(),
    registrationNormalised: text("registration_normalised").notNull(),
    /** The CURRENT owner. History lives in vehicle_owner_history. */
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    make: text("make").notNull(),
    model: text("model").notNull(),
    year: integer("year"),
    colour: text("colour"),
    chassisNo: text("chassis_no"),
    engineNo: text("engine_no"),
    fuelType: text("fuel_type").$type<FuelType>(),
    notes: text("notes"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("vehicles_registration_normalised_idx").on(
      table.registrationNormalised,
    ),
    index("vehicles_customer_id_idx").on(table.customerId),
  ],
);

export type Vehicle = typeof vehicles.$inferSelect;
export type NewVehicle = typeof vehicles.$inferInsert;

/* ── vehicle_owner_history (Phase 1) ─────────────────────────────────── */

/**
 * Append-only. A job card from 2024 must still show who owned the car then,
 * so past jobs are never reassigned when a car changes hands.
 * `to_date` null means this is the open, current row.
 */
export const vehicleOwnerHistory = pgTable(
  "vehicle_owner_history",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("vehicle_owner_history_vehicle_id_idx").on(table.vehicleId),
    index("vehicle_owner_history_customer_id_idx").on(table.customerId),
  ],
);

export type VehicleOwnerHistory = typeof vehicleOwnerHistory.$inferSelect;
export type NewVehicleOwnerHistory = typeof vehicleOwnerHistory.$inferInsert;

/* ── relations ───────────────────────────────────────────────────────── */

export const customersRelations = relations(customers, ({ many }) => ({
  vehicles: many(vehicles),
  ownerHistory: many(vehicleOwnerHistory),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  owner: one(customers, {
    fields: [vehicles.customerId],
    references: [customers.id],
  }),
  ownerHistory: many(vehicleOwnerHistory),
}));

export const vehicleOwnerHistoryRelations = relations(
  vehicleOwnerHistory,
  ({ one }) => ({
    vehicle: one(vehicles, {
      fields: [vehicleOwnerHistory.vehicleId],
      references: [vehicles.id],
    }),
    customer: one(customers, {
      fields: [vehicleOwnerHistory.customerId],
      references: [customers.id],
    }),
  }),
);
