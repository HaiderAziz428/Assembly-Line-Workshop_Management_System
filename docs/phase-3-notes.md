# Phase 3 — implementation notes

Invoices, payments, the PDF, and the public link.

This is the phase where correctness matters most, so most of the effort went
into making the guarantees hold *below* the application code.

## The guarantees, and where they actually live

| Guarantee | Enforced by |
|---|---|
| An issued invoice's money never changes | `invoices_immutable` trigger |
| Its snapshot never drifts | same trigger (name, phone, reg, token, issued_at) |
| Payments are append-only | `payments_no_update` / `payments_no_delete` triggers |
| A payment is a positive amount | `payments_amount_positive` check constraint |
| One invoice per job card | `invoices_job_card_unique` index |
| Numbers are never reused | `invoice_no_seq`, read inside the transaction |

The Server Actions check all of these too, but only so the user gets a
sentence rather than a stack trace. The triggers are the real guarantee —
they hold against a stray migration, a psql session, or a future version of
this codebase that has forgotten why the rule exists.

Status is deliberately *not* frozen: payments have to move it, and voiding
writes `void_reason`. Everything else on an issued invoice is rejected.

## Everything on an invoice is a snapshot

`customer_name`, `customer_phone`, `vehicle_reg`, `vehicle_desc` are copied,
and `invoice_lines` are copied out of `job_items` rather than referenced. The
foreign keys are kept for navigation only.

Verified directly: after issuing, the test edits the job's line items, adds a
new one, and changes the customer's phone number — the invoice's total, line
count, line text and phone are all unchanged.

## Money

Every `_paisa` column is `bigint`; there are twelve of them and a check
asserts none has drifted to a float type. Totals are computed as

```
subtotal = Σ line totals
discount = min(requested, subtotal)     // a discount cannot exceed the invoice
tax      = round((subtotal − discount) × rate)   // taxed after the discount
total    = subtotal − discount + tax
```

Taxing before the discount would overcharge, so the order is deliberate. Tax
defaults to 0 — most small workshops here do not charge it, and the column
exists so that turning it on later is a setting rather than a migration.

Overpayment is refused rather than accepted: it is almost always a digit too
many, and a payment cannot be edited afterwards.

`recordPayment` takes `SELECT … FOR UPDATE` on the invoice before checking the
balance, so two people at two screens cannot both be told there is room.

## PDF

`@react-pdf/renderer` at `/api/invoice/[token]/pdf`, Node runtime.

**The layout copies the workshop's printed invoice pad** (`INVOICE.jpeg`),
not a generic template: gear mark with the stacked gold wordmark and AUTO
REPAIR at the top left, INVOICE on a gold bar at the right, a two-column
INVOICE TO / INVOICE NO. block, one black-headed DESCRIPTION / AMOUNT table
with a full-height vertical rule, TOTAL in a bordered box, then the bank
details and address pinned to the foot.

The pad has no Qty or Rate columns, so a quantity other than one folds into
the description (`Spacer  × 2`) rather than getting a column of its own.

Two additions the pad cannot have, because it is a cash-on-delivery book and
this system takes instalments: a **Paid** line and a gold **BALANCE** row
appear inside the total box only once a payment exists, and a settled
invoice reads PAID IN FULL. Bank details come from the pad verbatim — a
wrong digit there is money that never arrives, so they live in
`lib/workshop.ts` rather than being retyped per document.

- The **logo is passed to the renderer as bytes**, not a path. An absolute
  Windows path reads as a URL and the image silently does not appear — no
  error, just a blank space where the mark should be.
- **Roboto is bundled** in `assets/fonts/` and registered by absolute path.
  A system font would render differently on Vercel than locally and nobody
  would notice until a customer's copy looked wrong. `next.config.ts` traces
  the directory so Vercel uploads it.
- **English only.** Urdu Nastaliq does not shape correctly in this renderer —
  the letters come out disconnected and the output is silently wrong. There is
  no Urdu rather than broken Urdu.
- Hyphenation is disabled; a customer-facing document should not break
  "replacement" across a line.
- Voided invoices carry a diagonal VOID watermark and drop the balance line.

Verified end to end over HTTP: 20 KB, one page, `FontFile2` present, and the
extracted text carries the right totals. A part-paid invoice shows BALANCE
DUE, a settled one shows "Paid in full", a voided one shows VOID.

## The public link

`/api/invoice/<32 random chars>` — no login, because the customer opens it
weeks later from a WhatsApp message and has no account.

- exempted from auth in `proxy.ts`; the signed-in redirect was narrowed to
  `/login` so staff can open the customer's view too
- `X-Robots-Tag: noindex, nofollow, noarchive` and `Referrer-Policy:
  no-referrer` via `next.config.ts`
- in-memory IP rate limit (40 views, 20 PDFs per minute)
- a wrong token returns exactly the same 404 as a missing one, so the URL
  cannot be used to probe which invoices exist

The token is 24 random bytes as base64url. Tested: 500 tokens, no repeats, no
shared prefixes.

## WhatsApp

`wa.me` links carry text only — they cannot attach a file. Two paths:

1. `navigator.canShare({ files })` → share the actual PDF through the native
   sheet (Android, modern iOS)
2. otherwise → `wa.me/{number}?text=…` with the public link in the message

The number goes through `toWhatsAppNumber()` from Phase 0: it must be
`923224188020`, no plus and no spaces, or the link silently fails to open a
chat rather than erroring.

## Verification

| Suite | Covers |
|---|---|
| `npm test` | 100 unit tests (32 new: totals, status, refusals, tokens, message) |
| `scripts/verify-phase3.ts` | 38 database checks |
| Playwright (ad hoc) | 36 browser checks |

The database script issues real invoices, so it refuses to run against a
database that already has any unless given `--reset-invoices`. Never pass
that against production.

## Two bugs fixed while verifying

**A `Date` in a raw `sql\`\`` fragment.** `sql\`${col} >= ${date}\`` does not
run the value through the column's type mapper, and postgres-js then rejects
the Date outright — the whole receivables page 500'd. `gte()`/`lte()` map it
correctly.

**The Amount column scrolled off the phone.** On the customer's own view, the
one number they came for was past the right edge. Qty and Rate now fold into
the description under 640px and Amount always stays visible.

## Seeding

```bash
npm run db:seed -- --reset
```

Issues 22 invoices against delivered work — paid, part paid, untouched, and
two voided so the receivables list has to prove it excludes them. `--reset`
briefly disables the payments trigger to clear demo data, which is the one
place that legitimately steps around the append-only rule.

**Your Supabase database has the Phase 3 schema and triggers but no
invoices.** Run the seed against it if you want demo data.

## Deliberately not done

No stock deduction, cost or margin figures, expenses or revenue charts —
Phase 4 and Phase 5 own those. No email, no customer login, no recurring or
fleet billing. No credit notes: void and reissue is the correction mechanism,
which is what makes the numbering trustworthy.
