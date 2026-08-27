/*
 * Covering indexes for the report aggregates.
 *
 * Nothing is precomputed and there is no materialised view: with a few
 * thousand invoices these queries are fast, and a view is complexity that
 * would have to be kept correct. Revisit only if a report exceeds 500ms on
 * real data.
 */

-- Revenue by issue date only ever looks at live invoices.
CREATE INDEX "invoices_issued_live_idx"
  ON "invoices" ("issued_at")
  WHERE "voided_at" IS NULL;
--> statement-breakpoint

-- Collected-in-period, grouped by the Pakistani calendar day.
CREATE INDEX "payments_received_at_idx"
  ON "payments" ("received_at");
--> statement-breakpoint

/*
 * Parts cost per job. Partial on kind so the index only carries the rows
 * the profit query actually reads — labour has no cost in this model.
 */
CREATE INDEX "job_items_parts_idx"
  ON "job_items" ("job_card_id")
  WHERE "kind" = 'part';
--> statement-breakpoint

-- Receivables ageing walks unpaid and partial invoices oldest first.
CREATE INDEX "invoices_outstanding_idx"
  ON "invoices" ("issued_at")
  WHERE "voided_at" IS NULL AND "status" IN ('unpaid', 'partial');
--> statement-breakpoint

-- Operations: turnaround and status counts over live job cards.
CREATE INDEX "job_cards_delivered_idx"
  ON "job_cards" ("delivered_at")
  WHERE "deleted_at" IS NULL AND "delivered_at" IS NOT NULL;
--> statement-breakpoint

-- Expenses are always read as a date range, live rows only.
CREATE INDEX "expenses_live_spent_on_idx"
  ON "expenses" ("spent_on" DESC)
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint

-- An expense of zero or less is a data-entry slip, not a credit.
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount_positive" CHECK ("amount_paisa" > 0);
