import { relations, sql } from "drizzle-orm";
import {
  bigint,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Phases 0–2. Domain tables arrive with the phase that owns them — do not
 * create a table ahead of its phase.
 *
 * Conventions that apply to every table here:
 *   - uuid pk defaulting to gen_random_uuid()
 *   - created_at / updated_at timestamptz not null default now()
 *   - deleted_at for soft delete; filter it out in every query
 *   - a normalised column beside every phone and registration, written on
 *     write and never computed on read
 *   - money is an integer count of paisa in a bigint, always named _paisa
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

/* ── job_cards (Phase 2) ─────────────────────────────────────────────── */

export const JOB_STATUSES = [
  "received",
  "in_progress",
  "awaiting_parts",
  "ready",
  "delivered",
  "cancelled",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** The board shows work in hand. Delivered and cancelled live under History. */
export const ACTIVE_JOB_STATUSES = [
  "received",
  "in_progress",
  "awaiting_parts",
  "ready",
] as const;

export const job_cards = pgTable(
  "job_cards",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /** JC-2026-0001, from job_no_seq. Never count(*) + 1. */
    jobNo: text("job_no").notNull(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    /**
     * The owner AT THIS TIME. Deliberately duplicates vehicles.customer_id:
     * if the car is sold next year this job card must still show who brought
     * it in and paid. Copied at creation and never updated afterwards.
     */
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    status: text("status").$type<JobStatus>().notNull().default("received"),
    /** What the customer reported. */
    complaint: text("complaint").notNull(),
    /** What we found. */
    diagnosis: text("diagnosis"),
    odometerKm: integer("odometer_km"),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    promisedAt: timestamp("promised_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** Mechanic name, free text — no staff table in this project. */
    assignedTo: text("assigned_to"),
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
    uniqueIndex("job_cards_job_no_unique").on(table.jobNo),
    index("job_cards_vehicle_received_idx").on(
      table.vehicleId,
      table.receivedAt.desc(),
    ),
    index("job_cards_received_idx").on(table.receivedAt.desc()),
    index("job_cards_customer_idx").on(table.customerId),
  ],
);

export type JobCard = typeof job_cards.$inferSelect;
export type NewJobCard = typeof job_cards.$inferInsert;

/* ── job_items (Phase 2) ─────────────────────────────────────────────── */

export const ITEM_KINDS = ["labour", "part"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/**
 * The workshop handles parts two ways and they must not be forced into one
 * shape. 'stock' comes off the shelf (Phase 4 decrements it); 'market' is
 * bought for this specific job and never enters stock.
 */
export const PART_SOURCES = ["stock", "market"] as const;
export type PartSource = (typeof PART_SOURCES)[number];

export const job_items = pgTable(
  "job_items",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    jobCardId: uuid("job_card_id")
      .notNull()
      .references(() => job_cards.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ItemKind>().notNull(),
    description: text("description").notNull(),
    /** Parts only; null for labour. */
    partSource: text("part_source").$type<PartSource>(),
    /** Market parts: which shop it came from. */
    vendor: text("vendor"),
    qty: numeric("qty", { precision: 10, scale: 2 }).notNull().default("1"),
    /** What the customer is charged, per unit. */
    unitPricePaisa: bigint("unit_price_paisa", { mode: "number" }).notNull(),
    /**
     * What WE paid, per unit. Optional this phase and central in Phase 4 —
     * but captured from day one, because it cannot be reconstructed later.
     */
    costPaisa: bigint("cost_paisa", { mode: "number" }),
    discountPaisa: bigint("discount_paisa", { mode: "number" })
      .notNull()
      .default(0),
    /**
     * qty * unit_price - discount, computed in the Server Action and stored.
     * Phase 5 aggregates thousands of these; recomputing per row at query
     * time is slow, and Phase 3's invoice snapshot copies this value.
     * The UI never sends it.
     */
    lineTotalPaisa: bigint("line_total_paisa", { mode: "number" }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("job_items_job_card_idx").on(table.jobCardId),
    index("job_items_description_idx").on(table.description),
  ],
);

export type JobItem = typeof job_items.$inferSelect;
export type NewJobItem = typeof job_items.$inferInsert;

/* ── relations ───────────────────────────────────────────────────────── */

export const customersRelations = relations(customers, ({ many }) => ({
  vehicles: many(vehicles),
  ownerHistory: many(vehicleOwnerHistory),
  jobCards: many(job_cards),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  owner: one(customers, {
    fields: [vehicles.customerId],
    references: [customers.id],
  }),
  ownerHistory: many(vehicleOwnerHistory),
  jobCards: many(job_cards),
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

export const jobCardsRelations = relations(job_cards, ({ one, many }) => ({
  vehicle: one(vehicles, {
    fields: [job_cards.vehicleId],
    references: [vehicles.id],
  }),
  customer: one(customers, {
    fields: [job_cards.customerId],
    references: [customers.id],
  }),
  items: many(job_items),
}));

export const jobItemsRelations = relations(job_items, ({ one }) => ({
  jobCard: one(job_cards, {
    fields: [job_items.jobCardId],
    references: [job_cards.id],
  }),
}));
