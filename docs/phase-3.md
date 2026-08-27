# Phase 3 — Invoices, Payments & WhatsApp Delivery

**Goal:** turn a finished job card into a permanent invoice, take money against it in
instalments, and get the document to the customer on WhatsApp. Know at any moment who owes
what.

This is the phase where correctness matters most. An invoice is a document a customer holds;
a payment record is the only proof of what was collected.

**Prerequisite:** Phase 2 acceptance criteria all met.

---

## Scope

**In:** invoice creation from a job card, immutable line snapshots, partial payments,
receivables, PDF generation, public tokenised invoice link, WhatsApp delivery, void and reissue.

**Out:** stock deduction, margin, expenses, revenue charts. Phase 5 owns reporting.

---

## Data model

```ts
invoices
  id               uuid pk
  invoice_no       text not null unique       // INV-2026-0001
  job_card_id      uuid not null unique references job_cards(id)
  customer_id      uuid not null references customers(id)   // snapshot
  vehicle_id       uuid not null references vehicles(id)    // snapshot
  customer_name    text not null              // snapshot, see below
  customer_phone   text not null              // snapshot
  vehicle_reg      text not null              // snapshot
  vehicle_desc     text not null              // "Toyota Corolla 2015"
  odometer_km      integer
  issued_at        timestamptz not null default now()
  subtotal_paisa   bigint not null
  discount_paisa   bigint not null default 0
  tax_paisa        bigint not null default 0
  total_paisa      bigint not null
  status           text not null default 'unpaid'   // unpaid|partial|paid|void
  void_reason      text
  voided_at        timestamptz
  public_token     text not null unique       // 32-char url-safe random
  notes            text
  created_at, updated_at

invoice_lines
  id                uuid pk
  invoice_id        uuid not null references invoices(id) on delete cascade
  kind              text not null
  description       text not null
  qty               numeric(10,2) not null
  unit_price_paisa  bigint not null
  discount_paisa    bigint not null default 0
  line_total_paisa  bigint not null
  sort_order        integer not null

payments
  id             uuid pk
  invoice_id     uuid not null references invoices(id)
  amount_paisa   bigint not null            // > 0 always
  method         text not null              // cash|bank|easypaisa|jazzcash|card|other
  received_at    timestamptz not null default now()
  reference      text                       // transaction id, cheque no
  note           text
  created_at
```

### Everything on an invoice is a snapshot

`customer_name`, `customer_phone`, `vehicle_reg`, `vehicle_desc` are copied, not joined. If
the customer changes their phone number next year, an invoice issued today must still show the
number that was on it. Foreign keys are kept for navigation; the text columns are the truth.

Likewise `invoice_lines` are **copied from** `job_items`, never referenced. Editing the job
card afterwards must not alter a document the customer already has.

### Nothing is ever edited or deleted

- Invoices: issue, or void with a reason. No updates to money columns after issue.
- Payments: append-only. A mistaken payment is corrected by voiding the invoice and reissuing,
  not by editing the row.
- Enforce it in the Server Action, and add a database trigger blocking `UPDATE` on
  `invoices.total_paisa` and any column of `payments`. The trigger is the real guarantee; the
  application check is only a nicer error message.

### Status is derived, never typed

```
paid_paisa = sum(payments.amount_paisa)
status = void         if voided_at is not null
       = 'paid'       if paid_paisa >= total_paisa
       = 'partial'    if paid_paisa > 0
       = 'unpaid'     otherwise
```

Recompute and write `status` inside the same transaction that inserts a payment. Never let a
user set it.

### Invoice numbering

`create sequence invoice_no_seq;` formatted `INV-{year}-{padded 4}`. Same rules as job numbers:
inside the transaction, never `count(*) + 1`. Voided numbers stay consumed — a gap in the
sequence is normal and correct, a reused number is not.

### Tax

Default `tax_paisa` to 0 and put a percentage in Settings, defaulting to off. Most small
workshops do not charge sales tax on the invoice. Build the column and the setting; do not
build a tax regime.

### Indexes

```sql
create index on invoices (customer_id, issued_at desc);
create index on invoices (status) where voided_at is null;
create index on invoices (issued_at desc);
create index on payments (invoice_id);
create index on payments (received_at desc);
```

---

## Flows

### Creating an invoice

From a job card, enabled when status is `ready` or `delivered` and at least one line item
exists. In one transaction:

1. Take the next invoice number
2. Copy customer and vehicle details into snapshot columns
3. Copy every `job_items` row into `invoice_lines`
4. Compute subtotal, apply invoice-level discount, apply tax, compute total
5. Generate `public_token` (32 chars, `crypto.randomBytes`)
6. Insert, set status `unpaid`

One invoice per job card, enforced by the unique constraint. If a second is needed, void the
first.

Show a confirmation step listing the lines and the total. Once issued it cannot be edited, and
the user should know that before clicking.

### Recording a payment

`/invoices/[id]` → **Take payment**. Amount defaults to the outstanding balance. Method
required. Amount must be positive and must not exceed the balance — overpayment is almost
always a typo, so block it and say so.

After insert, recompute `status` in the same transaction. Show the running ledger: each
payment with date, amount, method, and the balance after it.

### Voiding

Requires a reason. Sets `voided_at`, status `void`. Payments stay attached and are excluded
from revenue. A voided invoice remains visible and clearly marked — never hidden, or the
numbering looks tampered with.

---

## PDF

`@react-pdf/renderer`, generated on demand at `/api/invoice/[token]/pdf`.

Layout, single A4 page:

```
[gear mark]  ASSEMBLY LINE                     INVOICE
             Car Workshop · Multan             INV-2026-0041
             Multan Public School Road,        12 Aug 2026
             5 Marla Scheme, Multan
             0322 4188020
─────────────────────────────────────────────────────────
Bill to   Ali Raza · 0322 4188020
Vehicle   MNA-1234 · Toyota Corolla 2015 · 47,320 km
─────────────────────────────────────────────────────────
#  Description                    Qty    Rate      Amount
1  Engine oil change                1   2,500      2,500
2  Oil filter                       1     850        850
...
─────────────────────────────────────────────────────────
                                   Subtotal      8,450
                                   Discount        450
                                   TOTAL       Rs 8,000
                                   Paid          5,000
                                   BALANCE     Rs 3,000
─────────────────────────────────────────────────────────
Payments  12 Aug · Cash · Rs 5,000
```

Notes:

- **English only.** Urdu Nastaliq does not shape correctly in `@react-pdf/renderer`. Do not
  attempt it — the output is silently wrong, letters disconnected.
- Register a bundled font file; do not rely on a system font on the server.
- Show the balance prominently when unpaid. That line is why the customer keeps the document.
- Voided invoices render with a diagonal VOID watermark.

---

## Public invoice link

`/api/invoice/[token]` — no login. Token is the only credential, so it must be long, random,
and never sequential. Add `X-Robots-Tag: noindex`. Rate-limit by IP.

A clean HTML view with a **Download PDF** button. Works when the customer opens it on a phone
weeks later.

---

## WhatsApp delivery

`wa.me` links carry text only — they cannot attach a file. Two paths:

**Preferred (Android and modern iOS):** `navigator.share` with the PDF as a `File`. This opens
the native share sheet and puts the actual document into WhatsApp. Feature-detect with
`navigator.canShare({ files: [...] })`.

**Fallback (desktop, older browsers):** open
`https://wa.me/{number}?text={encoded}` with a message containing the public link.

```
Assembly Line Car Workshop
Invoice INV-2026-0041
MNA-1234 · Toyota Corolla

Total:   Rs 8,000
Paid:    Rs 5,000
Balance: Rs 3,000

View invoice: https://…/api/invoice/{token}
0322 4188020
```

Use `toWhatsAppNumber()` from Phase 0 — the number must be `923224188020`, no plus, no spaces,
or the link silently fails to open a chat.

---

## Screens

### `/invoices`
Filterable by status and date range. Default view: **unpaid and partial first**, oldest
first. This is the receivables list, and it is what the owner opens on a slow afternoon.

Header totals: outstanding this month, collected this month, invoice count.

### `/invoices/[id]`
Full invoice, payment ledger, balance, actions: Take payment · Download PDF · Send on
WhatsApp · Print · Void.

### `/customers/[id]`
Add an **Outstanding balance** figure and a list of their unpaid invoices. A customer with
three unpaid invoices should be obvious the moment their record opens.

---

## Server Actions

`lib/actions/invoices.ts` · `lib/actions/payments.ts`

```
createInvoiceFromJob(jobCardId, { discountPaisa, taxPercent, notes })
voidInvoice(invoiceId, reason)
recordPayment(invoiceId, { amountPaisa, method, receivedAt, reference, note })
getReceivables({ from, to })
```

Each runs in a transaction. Each returns a typed result, not a thrown database error.

---

## Acceptance criteria

- [ ] Invoice numbers sequential and unique under concurrent creation
- [ ] A job card can only produce one invoice; a second attempt is blocked with a clear message
- [ ] Editing job items after issuing does **not** change the invoice
- [ ] Changing the customer's phone number does **not** change an issued invoice
- [ ] A database trigger rejects any `UPDATE` on `invoices.total_paisa` and on `payments`
- [ ] Rs 8,000 invoice + Rs 5,000 payment → status `partial`, balance Rs 3,000
- [ ] A further Rs 3,000 → status `paid`, balance Rs 0
- [ ] Overpayment is rejected with a clear message
- [ ] Voiding requires a reason and excludes the invoice from receivables
- [ ] PDF renders on one A4 page with the correct total and balance
- [ ] Public link opens without login and is not indexable
- [ ] Guessing another invoice's token is infeasible (32 random chars, not sequential)
- [ ] WhatsApp share attaches the PDF where `navigator.canShare` supports files, and falls back to a link
- [ ] The receivables list shows every unpaid and partial invoice, oldest first
- [ ] All money arithmetic in integer paisa; no float anywhere in the path

---

## Do not do in this phase

No stock deduction, no cost or margin figures, no expense tracking, no revenue charts. No
email. No customer login. No recurring or consolidated fleet billing. No credit notes — void
and reissue is the correction mechanism.
