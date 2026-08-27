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
    /**
     * Set only for `part_source = 'stock'`. Declared after stock_items in
     * the file, so the reference is written lazily.
     */
    stockItemId: uuid("stock_item_id"),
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
    index("job_items_stock_item_idx").on(table.stockItemId),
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

/* ── invoices (Phase 3) ──────────────────────────────────────────────── */

export const INVOICE_STATUSES = ["unpaid", "partial", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/**
 * An invoice is a document the customer holds. Everything on it is a
 * snapshot — copied, not joined — so that changing a phone number or editing
 * the job card next month cannot alter what was handed over today.
 *
 * Nothing here is ever edited or deleted. Issue, or void with a reason.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /** INV-2026-0001, from invoice_no_seq. Gaps are correct; reuse is not. */
    invoiceNo: text("invoice_no").notNull(),
    /** One invoice per job card. A second needs the first voided. */
    jobCardId: uuid("job_card_id")
      .notNull()
      .references(() => job_cards.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),

    // Snapshots. The foreign keys above are for navigation; these are truth.
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    vehicleReg: text("vehicle_reg").notNull(),
    vehicleDesc: text("vehicle_desc").notNull(),
    odometerKm: integer("odometer_km"),

    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    subtotalPaisa: bigint("subtotal_paisa", { mode: "number" }).notNull(),
    discountPaisa: bigint("discount_paisa", { mode: "number" })
      .notNull()
      .default(0),
    taxPaisa: bigint("tax_paisa", { mode: "number" }).notNull().default(0),
    totalPaisa: bigint("total_paisa", { mode: "number" }).notNull(),

    /** Derived from payments, never typed by a user. */
    status: text("status").$type<InvoiceStatus>().notNull().default("unpaid"),
    voidReason: text("void_reason"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),

    /** 32 url-safe random chars. The only credential on the public link. */
    publicToken: text("public_token").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("invoices_invoice_no_unique").on(table.invoiceNo),
    uniqueIndex("invoices_job_card_unique").on(table.jobCardId),
    uniqueIndex("invoices_public_token_unique").on(table.publicToken),
    index("invoices_customer_issued_idx").on(
      table.customerId,
      table.issuedAt.desc(),
    ),
    index("invoices_issued_idx").on(table.issuedAt.desc()),
  ],
);

export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;

/**
 * Copied from job_items at issue, never referenced. Editing the job card
 * afterwards must not alter a document the customer already has.
 */
export const invoice_lines = pgTable(
  "invoice_lines",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ItemKind>().notNull(),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 10, scale: 2 }).notNull(),
    unitPricePaisa: bigint("unit_price_paisa", { mode: "number" }).notNull(),
    discountPaisa: bigint("discount_paisa", { mode: "number" })
      .notNull()
      .default(0),
    lineTotalPaisa: bigint("line_total_paisa", { mode: "number" }).notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (table) => [index("invoice_lines_invoice_idx").on(table.invoiceId)],
);

export type InvoiceLine = typeof invoice_lines.$inferSelect;
export type NewInvoiceLine = typeof invoice_lines.$inferInsert;

/* ── payments (Phase 3) ──────────────────────────────────────────────── */

export const PAYMENT_METHODS = [
  "cash",
  "bank",
  "easypaisa",
  "jazzcash",
  "card",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Append-only. A mistaken payment is corrected by voiding the invoice and
 * reissuing, never by editing the row — this table is the only proof of what
 * was actually collected.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
    method: text("method").$type<PaymentMethod>().notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Transaction id, cheque number. */
    reference: text("reference"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payments_invoice_idx").on(table.invoiceId),
    index("payments_received_idx").on(table.receivedAt.desc()),
  ],
);

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  jobCard: one(job_cards, {
    fields: [invoices.jobCardId],
    references: [job_cards.id],
  }),
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  vehicle: one(vehicles, {
    fields: [invoices.vehicleId],
    references: [vehicles.id],
  }),
  lines: many(invoice_lines),
  payments: many(payments),
}));

export const invoiceLinesRelations = relations(invoice_lines, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoice_lines.invoiceId],
    references: [invoices.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
}));

/* ── stock (Phase 4) ─────────────────────────────────────────────────── */

export const STOCK_CATEGORIES = [
  "oil",
  "filter",
  "plug",
  "fluid",
  "consumable",
  "other",
] as const;
export type StockCategory = (typeof STOCK_CATEGORIES)[number];

export const STOCK_UNITS = ["pc", "litre", "set"] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

/**
 * Shelf consumables only — oil, filters, plugs, fluids. A part bought from
 * the market for one specific job never enters this table; see the note on
 * `part_source` in job_items.
 */
export const stock_items = pgTable(
  "stock_items",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    category: text("category").$type<StockCategory>(),
    unit: text("unit").$type<StockUnit>().notNull().default("pc"),
    /**
     * A cached total. `stock_movements` is the ledger and the source of
     * truth; this is maintained inside the same transaction as every
     * movement so the stock screen is one row read rather than an aggregate
     * over a table that only grows. If the two ever diverge, the ledger is
     * right — see `npm run stock:verify`.
     *
     * Never written directly. Every change goes through a movement, so
     * "why is the count wrong" always has an answer.
     */
    qtyOnHand: numeric("qty_on_hand", { precision: 10, scale: 2 })
      .notNull()
      .default("0"),
    reorderLevel: numeric("reorder_level", { precision: 10, scale: 2 })
      .notNull()
      .default("0"),
    /** Most recent purchase price per unit. */
    lastCostPaisa: bigint("last_cost_paisa", { mode: "number" }),
    /** Default charge per unit. */
    salePricePaisa: bigint("sale_price_paisa", { mode: "number" }).notNull(),
    notes: text("notes"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("stock_items_name_idx").on(table.name)],
);

export type StockItem = typeof stock_items.$inferSelect;
export type NewStockItem = typeof stock_items.$inferInsert;

export const MOVEMENT_REASONS = [
  "purchase",
  "used",
  "adjustment",
  "return",
] as const;
export type MovementReason = (typeof MOVEMENT_REASONS)[number];

/** The ledger. Append-only in practice: corrections are new movements. */
export const stock_movements = pgTable(
  "stock_movements",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stock_items.id),
    /** Positive in, negative out. */
    delta: numeric("delta", { precision: 10, scale: 2 }).notNull(),
    reason: text("reason").$type<MovementReason>().notNull(),
    jobCardId: uuid("job_card_id").references(() => job_cards.id),
    /** Purchases only. */
    unitCostPaisa: bigint("unit_cost_paisa", { mode: "number" }),
    vendor: text("vendor"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("stock_movements_item_created_idx").on(
      table.stockItemId,
      table.createdAt.desc(),
    ),
    index("stock_movements_job_idx").on(table.jobCardId),
  ],
);

export type StockMovement = typeof stock_movements.$inferSelect;
export type NewStockMovement = typeof stock_movements.$inferInsert;

export const stockItemsRelations = relations(stock_items, ({ many }) => ({
  movements: many(stock_movements),
}));

export const stockMovementsRelations = relations(
  stock_movements,
  ({ one }) => ({
    item: one(stock_items, {
      fields: [stock_movements.stockItemId],
      references: [stock_items.id],
    }),
    jobCard: one(job_cards, {
      fields: [stock_movements.jobCardId],
      references: [job_cards.id],
    }),
  }),
);

/* ── expenses (Phase 5) ──────────────────────────────────────────────── */

/**
 * Fixed in code, deliberately. A free-text category becomes "Rent", "rent"
 * and "RENT " inside a month, and the report is then worthless.
 */
export const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "utilities",
  "tools",
  "fuel",
  "market_run",
  "misc",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/**
 * What the workshop spends that is not a part.
 *
 * Parts cost is NOT recorded here — it already lives on
 * `job_items.cost_paisa`. Putting it in both places double-counts it and
 * quietly halves the apparent profit.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /*
     * Plain text, not the union: since Phase 6 the category list is edited
     * in Settings, so the set of valid slugs is data rather than code. The
     * Server Action checks membership against the current list; the
     * constants below remain the defaults a fresh install starts with.
     */
    category: text("category").notNull(),
    description: text("description").notNull(),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
    /** The date it applies to, not the date it was typed in. */
    spentOn: date("spent_on").notNull(),
    vendor: text("vendor"),
    note: text("note"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("expenses_spent_on_idx").on(table.spentOn.desc()),
    index("expenses_category_spent_on_idx").on(
      table.category,
      table.spentOn.desc(),
    ),
  ],
);

export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;

/* ── app_settings (Phase 6) ──────────────────────────────────────────── */

/**
 * A single row, id fixed at 1. Not key/value: the settings are a known,
 * closed set, and a typed row means a typo in a key is a compile error
 * rather than a silently missing workshop address on every invoice.
 *
 * Every column is nullable. Null means "use the code default" from
 * lib/settings.ts, so an empty table is a working system and the invoice
 * pad's details survive as the fallback.
 */
export const app_settings = pgTable("app_settings", {
  /** Always 1. The check constraint makes a second row impossible. */
  id: integer("id").primaryKey().default(1),

  workshopName: text("workshop_name"),
  workshopTrade: text("workshop_trade"),
  workshopAddress: text("workshop_address"),
  workshopPhone: text("workshop_phone"),
  /** Blob URL of an uploaded logo; null falls back to the bundled mark. */
  logoUrl: text("logo_url"),

  /** "INV" gives INV-2026-0001. */
  invoicePrefix: text("invoice_prefix"),
  /**
   * Basis points, not a percent: 17.5% is 1750. A float here would put
   * 0.30000000000000004 rupees on an invoice.
   */
  defaultTaxBp: integer("default_tax_bp"),
  invoiceFooter: text("invoice_footer"),

  /**
   * The expense category list as [{ slug, label }]. Slugs are generated
   * once and never re-derived from the label, so renaming "Fuel" to
   * "Fuel and oil" does not orphan a year of expense rows.
   */
  expenseCategories: text("expense_categories"),

  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type AppSettings = typeof app_settings.$inferSelect;
export type NewAppSettings = typeof app_settings.$inferInsert;

/* ── reminders (Phase 6) ─────────────────────────────────────────────── */

export const REMINDER_TYPES = ["service", "inspection", "custom"] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

/**
 * "If a delivered job mentions `oil`, the car is due an oil change in
 * 5,000 km or 6 months."
 *
 * A table rather than a constant because the workshop knows its own
 * intervals — Multan dust is not the manufacturer's test track — and
 * changing one should not need a deploy.
 */
export const reminder_rules = pgTable(
  "reminder_rules",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /** Matched case-insensitively against every line item description. */
    matchText: text("match_text").notNull(),
    /** What the generated reminder will be called. */
    label: text("label").notNull(),
    type: text("type").$type<ReminderType>().notNull().default("service"),
    /** Either may be null; a rule with both fires on whichever lands first. */
    intervalKm: integer("interval_km"),
    intervalMonths: integer("interval_months"),
    active: text("active").$type<"yes" | "no">().notNull().default("yes"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("reminder_rules_sort_idx").on(table.sortOrder)],
);

export type ReminderRule = typeof reminder_rules.$inferSelect;
export type NewReminderRule = typeof reminder_rules.$inferInsert;

/**
 * A car that had an oil change 5,000 km ago is a job waiting to be booked.
 * Without this row the customer drifts to whoever is nearest.
 *
 * Nothing here sends anything. A person opens /reminders, reads the list,
 * and taps WhatsApp — see docs/phase-6-notes.md for why.
 */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    /**
     * Who to contact. Copied at creation like job_cards.customer_id, so a
     * reminder raised before the car was sold still names the person who
     * actually had the work done.
     */
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    type: text("type").$type<ReminderType>().notNull().default("service"),
    label: text("label").notNull(),
    /** At least one of due_date / due_odometer — enforced in migration 0012. */
    dueDate: date("due_date"),
    dueOdometer: integer("due_odometer"),
    sourceJobId: uuid("source_job_id").references(() => job_cards.id),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    note: text("note"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    /** The /reminders list: open rows, soonest first. */
    index("reminders_due_date_idx").on(table.dueDate),
    index("reminders_vehicle_idx").on(table.vehicleId),
    index("reminders_customer_idx").on(table.customerId),
  ],
);

export type Reminder = typeof reminders.$inferSelect;
export type NewReminder = typeof reminders.$inferInsert;

/* ── vehicle_photos (Phase 6) ────────────────────────────────────────── */

export const PHOTO_KINDS = ["intake", "delivery", "damage", "other"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/**
 * Photographs of the car at drop-off. This exists to settle "that scratch
 * was already there", which every workshop argues about and usually loses.
 *
 * The image itself is in blob storage, never in Postgres. These rows are
 * private: they are behind auth and are deliberately absent from the
 * public invoice link.
 */
export const vehicle_photos = pgTable(
  "vehicle_photos",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    /** Cascades: deleting the job card should not leave orphan rows. */
    jobCardId: uuid("job_card_id")
      .notNull()
      .references(() => job_cards.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    url: text("url").notNull(),
    /** Kept so the blob can be deleted from storage, not just from the table. */
    storageKey: text("storage_key"),
    kind: text("kind").$type<PhotoKind>().notNull().default("intake"),
    caption: text("caption"),
    /** After compression. Shown in the UI so a fat upload is visible. */
    bytes: integer("bytes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("vehicle_photos_job_idx").on(table.jobCardId),
    index("vehicle_photos_vehicle_idx").on(table.vehicleId),
  ],
);

export type VehiclePhoto = typeof vehicle_photos.$inferSelect;
export type NewVehiclePhoto = typeof vehicle_photos.$inferInsert;

/* ── relations (Phase 6) ─────────────────────────────────────────────── */

export const remindersRelations = relations(reminders, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [reminders.vehicleId],
    references: [vehicles.id],
  }),
  customer: one(customers, {
    fields: [reminders.customerId],
    references: [customers.id],
  }),
  sourceJob: one(job_cards, {
    fields: [reminders.sourceJobId],
    references: [job_cards.id],
  }),
}));

export const vehiclePhotosRelations = relations(vehicle_photos, ({ one }) => ({
  jobCard: one(job_cards, {
    fields: [vehicle_photos.jobCardId],
    references: [job_cards.id],
  }),
  vehicle: one(vehicles, {
    fields: [vehicle_photos.vehicleId],
    references: [vehicles.id],
  }),
}));
