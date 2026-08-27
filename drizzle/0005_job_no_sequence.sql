-- Job numbering. Read inside the insert transaction.
--
-- Not count(*) + 1: two cars arriving at once collide on that, and it
-- silently reuses a number after a delete. A sequence does neither.
CREATE SEQUENCE IF NOT EXISTS job_no_seq;
--> statement-breakpoint

-- The board only ever looks at live, active jobs.
CREATE INDEX "job_cards_active_status_idx"
  ON "job_cards" ("status")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint

-- Description autocomplete on the line-item row: the same twenty labour
-- descriptions recur constantly.
CREATE INDEX "job_items_description_trgm"
  ON "job_items" USING gin ("description" gin_trgm_ops);
