# Phase 2 — Job Cards & Vehicle History

**Goal:** the daily working surface. A car arrives, a job card is opened, work and parts are
added, status moves along, the car is delivered. The vehicle page now shows everything ever
done to that car.

**Prerequisite:** Phase 1 acceptance criteria all met.

---

## Scope

**In:** job card records, line items for labour and parts, the shop-floor board, the vehicle
service history timeline, job card printout for the mechanic.

**Out:** invoices, payments, stock deduction. Job cards hold prices, but nothing is billed and
no stock moves yet. A part typed here is free text plus a price — Phase 4 connects it to stock.

---

## Data model

```ts
job_cards
  id            uuid pk
  job_no        text not null unique        // JC-2026-0001
  vehicle_id    uuid not null references vehicles(id)
  customer_id   uuid not null references customers(id)   // owner AT THIS TIME
  status        text not null default 'received'
  complaint     text not null               // what the customer reported
  diagnosis     text                        // what we found
  odometer_km   integer
  received_at   timestamptz not null default now()
  promised_at   timestamptz
  delivered_at  timestamptz
  assigned_to   text                        // mechanic name, free text
  notes         text
  deleted_at    timestamptz
  created_at, updated_at

job_items
  id                uuid pk
  job_card_id       uuid not null references job_cards(id) on delete cascade
  kind              text not null            // 'labour' | 'part'
  description       text not null
  part_source       text                     // 'stock' | 'market'  (parts only, null for labour)
  vendor            text                     // market parts: which shop
  qty               numeric(10,2) not null default 1
  unit_price_paisa  bigint not null          // what the customer is charged, per unit
  cost_paisa        bigint                   // what WE paid, per unit — nullable this phase
  discount_paisa    bigint not null default 0
  line_total_paisa  bigint not null          // qty * unit_price - discount, computed on write
  sort_order        integer not null default 0
  created_at, updated_at
```

### Why `customer_id` is stored on the job card

It duplicates `vehicles.customer_id`, deliberately. If the car is sold next year, this job
card must still show who actually brought it in and paid. Copy the current owner at creation
and never update it afterwards.

### `line_total_paisa` is stored, not computed on read

Compute it in the Server Action and store it. Reports in Phase 5 aggregate thousands of these
rows; recomputing per row at query time is slow, and a stored value is what the invoice
snapshot in Phase 3 will copy.

Recompute and rewrite it on every edit of the row. Never let the UI send it.

### Job numbering

```sql
create sequence job_no_seq;
```

Format as `JC-{year}-{padded 4}`. Read the sequence inside the insert transaction. Do not use
`count(*) + 1` — two cars arriving at once will collide, and it silently reuses numbers after
a delete.

### Indexes

```sql
create index on job_cards (vehicle_id, received_at desc);
create index on job_cards (status) where deleted_at is null;
create index on job_cards (received_at desc);
create index on job_items (job_card_id);
```

---

## Status lifecycle

```
received → in_progress → awaiting_parts ⇄ in_progress → ready → delivered
                                                              ↘ cancelled
```

Rules:

- `in_progress` requires at least one line item, or a diagnosis
- `delivered` sets `delivered_at` automatically
- Moving out of `delivered` is not allowed — cancel and open a new job card instead
- `cancelled` requires a reason, stored in `notes`
- Status changes are a dedicated Server Action, never a generic field update

Do not build a full state machine library. A `canTransition(from, to)` function and a switch
statement is the right size.

---

## Screens

### `/jobs` — the board

The screen the counter lives on. Columns for `received`, `in_progress`, `awaiting_parts`,
`ready`. Delivered and cancelled are excluded — a separate **History** tab handles those.

Each card shows: plate (large), make/model, customer first name, time since arrival, item
count, running total, mechanic.

**Highlight anything overdue** — `promised_at` in the past and not yet `ready`. This is the
board's real job: telling you at a glance which customer is about to be annoyed.

On mobile, columns become a horizontally swipeable set with a status filter. Do not attempt
drag-and-drop on touch — a status dropdown on each card is faster and does not misfire.

### `/jobs/new`

Vehicle picker first (reuse Phase 1 search), then everything else. **Odometer is required** —
Phase 6 reminders depend on it and it cannot be recovered later. Prefill it with the last
recorded reading for that vehicle and warn if the new value is lower.

Complaint is required. Promised date defaults to today at 18:00 Pakistan time.

### `/jobs/[id]` — detail and the working screen

```
Header    JC-2026-0041 · MNA-1234 · Toyota Corolla 2015
          Ali Raza · 0322 4188020 · [WhatsApp]
          Status dropdown · odometer · received · promised
Complaint / diagnosis (inline editable)
── Line items ──────────────────────────
   Labour                                     qty   rate   total
   Parts   (source badge: Stock / Market)
   [ + Add labour ]  [ + Add part ]
                              Subtotal · Discount · Total
── Actions ─────────────────────────────
   [ Print job card ]   [ Create invoice ]  ← Phase 3, disabled stub
```

Line item entry must be fast: inline row, keyboard-first, Enter saves and opens the next row.
Adding six items should not mean six modal dialogs.

Autocomplete descriptions from previously used values — the same twenty labour descriptions
recur constantly ("engine oil change", "front brake pads", "AC gas refill").

For a part, the source toggle (Stock / Market) is required. Market parts reveal a **vendor**
and a **cost** field. Cost is optional this phase and becomes important in Phase 4 — but
capture it from day one, because it cannot be reconstructed afterwards.

### `/jobs/[id]/print`

A4 print view for the workshop floor: plate, customer, complaint, odometer, checklist of items,
space for the mechanic's notes and a signature. Deliberately without prices — this copy goes
to the mechanic, not the customer.

### Vehicle page — service history

Fill the empty section from Phase 1. Reverse-chronological timeline:

```
● 12 Aug 2026 · 47,320 km · JC-2026-0041 · Delivered · Rs 8,450
  Engine oil change, oil filter, front brake pads
● 03 Mar 2026 · 41,880 km · JC-2026-0018 · Delivered · Rs 3,200
  AC gas refill
```

Each entry expands to full line items and links to the job card. Show total spend on this
vehicle and the visit count at the top.

---

## Server Actions

`lib/actions/jobs.ts`

```
createJobCard, updateJobCard, changeJobStatus, softDeleteJobCard
addJobItem, updateJobItem, deleteJobItem, reorderJobItems
getVehicleHistory(vehicleId)
```

`changeJobStatus` validates the transition and writes `delivered_at` where relevant.
All item mutations recompute `line_total_paisa` server-side.

---

## Acceptance criteria

- [ ] Job numbers are sequential, unique, and gapless under concurrent creation (test with parallel inserts)
- [ ] A job card cannot be created without a vehicle, complaint and odometer
- [ ] An odometer lower than the vehicle's last reading warns but does not block (clusters do get replaced)
- [ ] The board shows only active jobs; delivered and cancelled live under History
- [ ] Overdue jobs are visually distinct on the board
- [ ] Adding six line items by keyboard alone takes under 60 seconds
- [ ] Line totals recompute correctly on quantity, price and discount edits
- [ ] A part must have a source of Stock or Market; market parts capture vendor
- [ ] Vehicle history shows every job in reverse chronological order with totals
- [ ] Selling a vehicle to a new owner leaves old job cards attached to the old owner
- [ ] `delivered` sets `delivered_at`; a delivered job cannot return to `in_progress`
- [ ] Print view renders on one A4 page with no prices
- [ ] The board is usable one-handed at 390px

---

## Do not do in this phase

No invoices, no payments, no PDF, no WhatsApp sending. Do not decrement stock — Phase 4 owns
that. Do not build time tracking, mechanic commission, or photo upload. Do not build
drag-and-drop on the board.
