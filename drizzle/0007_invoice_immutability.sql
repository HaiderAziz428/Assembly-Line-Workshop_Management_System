-- Invoice numbering. Read inside the insert transaction, like job numbers.
-- Voided numbers stay consumed: a gap is normal and correct, a reused
-- number is not.
CREATE SEQUENCE IF NOT EXISTS invoice_no_seq;
--> statement-breakpoint

-- Receivables only ever looks at live invoices.
CREATE INDEX "invoices_status_live_idx"
  ON "invoices" ("status")
  WHERE "voided_at" IS NULL;
--> statement-breakpoint

/*
 * Immutability.
 *
 * The Server Actions already refuse to edit these, but an application check
 * is only a nicer error message. These triggers are the actual guarantee —
 * they hold against a stray migration, a psql session, or a future version
 * of this codebase that forgets why the rule exists.
 */

-- An issued invoice's money never changes. Status moves (payments arrive),
-- and voiding writes void_reason/voided_at — everything else is frozen.
CREATE OR REPLACE FUNCTION invoices_reject_money_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.total_paisa IS DISTINCT FROM OLD.total_paisa THEN
    RAISE EXCEPTION
      'invoices.total_paisa is immutable (invoice %). Void and reissue instead.',
      OLD.invoice_no;
  END IF;

  IF NEW.subtotal_paisa IS DISTINCT FROM OLD.subtotal_paisa
     OR NEW.discount_paisa IS DISTINCT FROM OLD.discount_paisa
     OR NEW.tax_paisa IS DISTINCT FROM OLD.tax_paisa THEN
    RAISE EXCEPTION
      'invoice money columns are immutable (invoice %). Void and reissue instead.',
      OLD.invoice_no;
  END IF;

  -- The snapshot is the whole point: it must not drift toward the live record.
  IF NEW.invoice_no IS DISTINCT FROM OLD.invoice_no
     OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
     OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
     OR NEW.vehicle_reg IS DISTINCT FROM OLD.vehicle_reg
     OR NEW.vehicle_desc IS DISTINCT FROM OLD.vehicle_desc
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR NEW.public_token IS DISTINCT FROM OLD.public_token THEN
    RAISE EXCEPTION
      'invoice snapshot columns are immutable (invoice %).',
      OLD.invoice_no;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE TRIGGER invoices_immutable
  BEFORE UPDATE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION invoices_reject_money_update();
--> statement-breakpoint

-- Payments are append-only in every column.
CREATE OR REPLACE FUNCTION payments_reject_change()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION
    'payments are append-only. Void the invoice and reissue to correct a mistake.';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE TRIGGER payments_no_update
  BEFORE UPDATE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION payments_reject_change();
--> statement-breakpoint

CREATE TRIGGER payments_no_delete
  BEFORE DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION payments_reject_change();
--> statement-breakpoint

-- A payment is money received; zero or negative is a data-entry error.
ALTER TABLE "payments"
  ADD CONSTRAINT payments_amount_positive CHECK ("amount_paisa" > 0);
--> statement-breakpoint

-- An invoice line total can be zero (a goodwill item) but never negative.
ALTER TABLE "invoice_lines"
  ADD CONSTRAINT invoice_lines_total_non_negative CHECK ("line_total_paisa" >= 0);
--> statement-breakpoint

ALTER TABLE "invoices"
  ADD CONSTRAINT invoices_total_non_negative CHECK ("total_paisa" >= 0);
