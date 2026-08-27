-- Indexes drizzle-kit cannot express in the schema DSL.

-- Partial uniques. A soft-deleted customer must not block re-registering
-- their phone number, and the same goes for a plate.
CREATE UNIQUE INDEX "customers_phone_normalised_active_unique"
  ON "customers" ("phone_normalised")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_registration_normalised_active_unique"
  ON "vehicles" ("registration_normalised")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint

-- Trigram indexes for fuzzy name search and chassis prefix matching.
CREATE INDEX "customers_name_trgm"
  ON "customers" USING gin ("name" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "vehicles_chassis_trgm"
  ON "vehicles" USING gin ("chassis_no" gin_trgm_ops);
--> statement-breakpoint

-- Search only ever looks at live rows; keep the scans off the dead ones.
CREATE INDEX "customers_active_recent_idx"
  ON "customers" ("updated_at" DESC)
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "vehicles_active_recent_idx"
  ON "vehicles" ("updated_at" DESC)
  WHERE "deleted_at" IS NULL;
