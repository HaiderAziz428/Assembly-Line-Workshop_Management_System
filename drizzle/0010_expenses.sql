CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"spent_on" date NOT NULL,
	"vendor" text,
	"note" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "expenses_spent_on_idx" ON "expenses" USING btree ("spent_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "expenses_category_spent_on_idx" ON "expenses" USING btree ("category","spent_on" DESC NULLS LAST);