CREATE TABLE "job_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_no" text NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"complaint" text NOT NULL,
	"diagnosis" text,
	"odometer_km" integer,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"promised_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"assigned_to" text,
	"notes" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_card_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"part_source" text,
	"vendor" text,
	"qty" numeric(10, 2) DEFAULT '1' NOT NULL,
	"unit_price_paisa" bigint NOT NULL,
	"cost_paisa" bigint,
	"discount_paisa" bigint DEFAULT 0 NOT NULL,
	"line_total_paisa" bigint NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_cards" ADD CONSTRAINT "job_cards_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_cards" ADD CONSTRAINT "job_cards_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_items" ADD CONSTRAINT "job_items_job_card_id_job_cards_id_fk" FOREIGN KEY ("job_card_id") REFERENCES "public"."job_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_cards_job_no_unique" ON "job_cards" USING btree ("job_no");--> statement-breakpoint
CREATE INDEX "job_cards_vehicle_received_idx" ON "job_cards" USING btree ("vehicle_id","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "job_cards_received_idx" ON "job_cards" USING btree ("received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "job_cards_customer_idx" ON "job_cards" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "job_items_job_card_idx" ON "job_items" USING btree ("job_card_id");--> statement-breakpoint
CREATE INDEX "job_items_description_idx" ON "job_items" USING btree ("description");