-- A reminder with neither a date nor an odometer target can never become
-- due. It would sit in the table forever, invisible on every screen, and
-- the workshop would believe the customer had been reminded.
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_needs_a_target"
  CHECK ("due_date" IS NOT NULL OR "due_odometer" IS NOT NULL);
--> statement-breakpoint

-- An odometer reading counts up. A target below the reading it was raised
-- from is already in the past and would fire immediately, every time.
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_odometer_positive"
  CHECK ("due_odometer" IS NULL OR "due_odometer" > 0);
--> statement-breakpoint

-- The /reminders list only ever reads open rows. A partial index over just
-- those keeps it small however many years of completed reminders pile up
-- behind it.
CREATE INDEX "reminders_open_due_idx" ON "reminders" ("due_date")
  WHERE "completed_at" IS NULL
    AND "dismissed_at" IS NULL
    AND "deleted_at" IS NULL;
--> statement-breakpoint

-- Settings is one row. Without this a second row is possible, and which of
-- the two the invoice reads would depend on the planner.
ALTER TABLE "app_settings"
  ADD CONSTRAINT "app_settings_single_row" CHECK ("id" = 1);
--> statement-breakpoint

-- Tax as basis points: 0 to 100% inclusive. A percent typed as 17.5 into a
-- basis-point column would be 0.175% and nobody would notice for a month.
ALTER TABLE "app_settings"
  ADD CONSTRAINT "app_settings_tax_bp_range"
  CHECK ("default_tax_bp" IS NULL OR ("default_tax_bp" >= 0 AND "default_tax_bp" <= 10000));
--> statement-breakpoint

-- A rule that grants neither a distance nor a duration produces a reminder
-- due on the day it is created.
ALTER TABLE "reminder_rules"
  ADD CONSTRAINT "reminder_rules_needs_an_interval"
  CHECK ("interval_km" IS NOT NULL OR "interval_months" IS NOT NULL);
--> statement-breakpoint

ALTER TABLE "reminder_rules"
  ADD CONSTRAINT "reminder_rules_intervals_positive"
  CHECK (("interval_km" IS NULL OR "interval_km" > 0)
     AND ("interval_months" IS NULL OR "interval_months" > 0));
--> statement-breakpoint

-- Two rules matching the same word would raise the same reminder twice on
-- every delivery.
CREATE UNIQUE INDEX "reminder_rules_match_unique" ON "reminder_rules" (lower("match_text"));
--> statement-breakpoint

-- The starting intervals from the brief. These are a starting point, not a
-- specification — the workshop edits them in Settings, and it knows what
-- Multan dust does to an air filter better than this file does.
INSERT INTO "reminder_rules"
  ("match_text", "label", "type", "interval_km", "interval_months", "sort_order")
VALUES
  ('oil',    'Engine oil change', 'service',     5000,  6, 0),
  ('filter', 'Filter change',     'service',    10000, 12, 1),
  ('brake',  'Brake check',       'inspection', 15000, 12, 2)
ON CONFLICT DO NOTHING;
