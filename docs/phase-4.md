# Phase 4 — Parts, Stock & Margin

**Goal:** know what is on the shelf, know what every part actually cost, and know what each
job earned rather than only what it billed.

**Prerequisite:** Phase 3 acceptance criteria all met.

---

## Read this first — the two kinds of part

This workshop handles parts two different ways. Forcing them into one model is the single
biggest mistake available in this phase.

**Stocked consumables.** Engine oil, oil filters, air filters, spark plugs, brake fluid,
coolant. Bought ahead in small quantities and kept on the shelf. Selecting one on a job card
must decrement stock and record what it cost. Running low must be visible before it runs out.

**Market purchases.** The customer needs a part the workshop does not keep. A worker goes to
the market, buys it, brings it back, fits it, and the customer pays the workshop. This part
**never enters stock**. What matters is what was paid, what the customer is charged, and which
shop it came from.

Do not model market purchases as an instant stock-in followed by a stock-out. It corrupts the
stock figures, it corrupts turnover reporting, and it makes the shelf count untrustworthy —
which means nobody uses it.

`job_items.part_source` already distinguishes them from Phase 2. This phase gives each branch
its behaviour.

---

## Scope

**In:** stock items, stock movements, deduction on use, restock recording, low-stock alerts,
cost capture on market parts, margin per job and per invoice.

**Out:** supplier records, purchase orders, barcodes, stock valuation methods (FIFO/LIFO),
multi-location stock. Not needed and each is a project.

---

## Data model

```ts
stock_items
  id                 uuid pk
  name               text not null              // "Toyota genuine oil filter 90915-YZZE1"
  category           text                       // oil | filter | plug | fluid | consumable | other
  unit               text not null default 'pc' // pc | litre | set
  qty_on_hand        numeric(10,2) not null default 0
  reorder_level      numeric(10,2) not null default 0
  last_cost_paisa    bigint                     // most recent purchase price per unit
  sale_price_paisa   bigint not null            // default charge per unit
  notes              text
  deleted_at         timestamptz
  created_at, updated_at

stock_movements
  id               uuid pk
  stock_item_id    uuid not null references stock_items(id)
  delta            numeric(10,2) not null    // +in, -out
  reason           text not null             // purchase|used|adjustment|return
  job_card_id      uuid references job_cards(id)
  unit_cost_paisa  bigint                    // purchases only
  vendor           text
  note             text
  created_by       uuid references users(id)
  created_at
```

### `job_items` additions

```ts
job_items
  + stock_item_id  uuid references stock_items(id)   // stock parts only
  // cost_paisa already exists from Phase 2 — it becomes required for parts here
```

### `qty_on_hand` is a cached total

`stock_movements` is the ledger and the source of truth. `qty_on_hand` is maintained inside
the same transaction as every movement, so a stock screen is one row read rather than an
aggregate over a growing table.

Add a reconciliation script — `npm run stock:verify` — that recomputes every item's quantity
from its movements and reports mismatches. Run it after any incident. If the two ever diverge,
the ledger is right.

### Never write `qty_on_hand` directly

Every change goes through a movement. A stock adjustment after a physical count is a movement
with reason `adjustment` and a note. That way "why is the count wrong" always has an answer.

### Indexes

```sql
create index on stock_movements (stock_item_id, created_at desc);
create index on stock_movements (job_card_id);
create index on stock_items (category) where deleted_at is null;
```

---

## Behaviour

### Adding a stock part to a job card

1. Part picker searches `stock_items` by name and category
2. Selecting one prefills `unit_price_paisa` from `sale_price_paisa` and `cost_paisa` from
   `last_cost_paisa`; both stay editable
3. On save, in one transaction: insert the `job_items` row, insert a `stock_movements` row
   with `delta = -qty` and reason `used`, decrement `qty_on_hand`

**Allow the quantity to go negative, with a warning.** A hard block is wrong here — the part
is physically in the mechanic's hand, and refusing to record it means the job card becomes a
lie. Show the negative in red on the stock screen so it gets reconciled.

Editing the quantity on an existing stock line writes a compensating movement, not an edit of
the original. Deleting the line writes a `return` movement restoring the quantity.

### Adding a market part

Unchanged from Phase 2 except that **cost and vendor become required**. No stock movement, no
`stock_item_id`.

Autocomplete vendor from previously used values — the same four or five shops recur.

If the same market part is bought repeatedly, offer a one-click **Add to stock list** on the
job item, creating a `stock_items` row prefilled from it. This is how the stock list should
grow: from real usage, not from a data-entry session nobody will ever do.

### Restocking

`/stock/[id]/restock` — quantity, unit cost, vendor, date. Writes a `purchase` movement,
increments `qty_on_hand`, updates `last_cost_paisa`.

Deliberately not a purchase order system. One form, four fields.

---

## Margin

With `cost_paisa` on every part line, real numbers become available.

```
job_parts_cost   = Σ (cost_paisa × qty)   over kind='part'
job_revenue      = Σ line_total_paisa     over all lines
job_gross_margin = job_revenue − job_parts_cost
```

Labour has no direct cost in this model. That is intentional — the workshop does not track
mechanic hours per job, and inventing an hourly cost would produce a confident wrong number.
Gross margin here means revenue minus parts cost, and every screen showing it must say so.

Show margin on:

- the job card, beneath the total, as amount and percentage
- the invoice detail page (internal view only — **never on the PDF or the public link**)
- the stock item page: units sold, average cost, average sale price

Guard the public invoice route explicitly against leaking cost. A customer seeing what you
paid for their oil filter is a bad afternoon.

---

## Screens

### `/stock`
Table: name, category, on hand, reorder level, sale price, last cost. Sorted with low stock
first. Row highlighted amber at or below reorder level, red when negative.

Header: item count, how many are low, total stock value at last cost.

### `/stock/new` and `/stock/[id]`
Detail page shows the movement ledger — every in and out with date, reason, and the job it
went to. This is the answer to "where did eight litres of oil go".

### `/stock/alerts`
Everything at or below reorder level. The list to check before going to the market.

### Dashboard
A **Low stock** card listing the top five items needing reorder.

---

## Server Actions

`lib/actions/stock.ts`

```
createStockItem, updateStockItem, softDeleteStockItem
restockItem(itemId, { qty, unitCostPaisa, vendor, date })
adjustStock(itemId, { newQty, note })          // writes an 'adjustment' movement
consumeForJob(jobItemId)                        // called inside addJobItem
returnToStock(jobItemId)                        // called on line delete
promoteMarketPartToStock(jobItemId)
getLowStock()
getJobMargin(jobCardId)
```

---

## Acceptance criteria

- [ ] Adding a stock part decrements `qty_on_hand` and writes a `used` movement in one transaction
- [ ] Adding a market part writes **no** stock movement
- [ ] Deleting a stock line restores the quantity via a `return` movement, not by editing the original
- [ ] Changing the quantity on a stock line writes a compensating movement
- [ ] Stock is allowed to go negative, shown in red, with a warning at entry
- [ ] Restocking increments quantity and updates `last_cost_paisa`
- [ ] `npm run stock:verify` recomputes from movements and reports zero mismatches after a mixed test run
- [ ] Cost and vendor are required on market parts
- [ ] Job margin = revenue − parts cost, correct on a job with both stock and market parts
- [ ] Margin appears on the internal invoice page and **nowhere** in the PDF or public link
- [ ] Items at or below reorder level appear in `/stock/alerts` and on the dashboard
- [ ] Promoting a market part creates a stock item prefilled with its name, cost and price

---

## Do not do in this phase

No suppliers table, no purchase orders, no barcode scanning, no FIFO or weighted-average
valuation, no stock transfers, no expiry tracking. No labour cost or mechanic hourly rate.
Do not block a job card because stock is insufficient.
