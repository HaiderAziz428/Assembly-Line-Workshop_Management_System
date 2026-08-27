-- The foreign key drizzle-kit could not express: job_items.stock_item_id is
-- declared before stock_items exists in the schema file, so the reference is
-- added here.
ALTER TABLE "job_items"
  ADD CONSTRAINT "job_items_stock_item_id_fk"
  FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_items"("id");
--> statement-breakpoint

-- A movement of zero changes nothing and only makes the ledger harder to
-- read. Negative quantities on hand ARE allowed — the part is already in the
-- mechanic's hand and refusing to record it would make the job card a lie —
-- so there is deliberately no constraint on stock_items.qty_on_hand.
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_delta_not_zero" CHECK ("delta" <> 0);
--> statement-breakpoint

-- A purchase is the only movement that carries a unit cost, and it must be
-- an inbound one.
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_purchase_is_inbound"
  CHECK ("reason" <> 'purchase' OR "delta" > 0);
--> statement-breakpoint

-- Selling below zero is allowed; selling at a negative price is not.
ALTER TABLE "stock_items"
  ADD CONSTRAINT "stock_items_sale_price_non_negative" CHECK ("sale_price_paisa" >= 0);
--> statement-breakpoint

ALTER TABLE "stock_items"
  ADD CONSTRAINT "stock_items_last_cost_non_negative"
  CHECK ("last_cost_paisa" IS NULL OR "last_cost_paisa" >= 0);
--> statement-breakpoint

-- The stock screen only ever lists live items, low ones first.
CREATE INDEX "stock_items_live_category_idx"
  ON "stock_items" ("category")
  WHERE "deleted_at" IS NULL;
