# Phase 4 — implementation notes

Stock, the movement ledger, and margin.

## The two kinds of part stayed apart

This is the thing the brief warns about, and the code keeps them separate all
the way down:

| | Stock part | Market part |
|---|---|---|
| `part_source` | `stock` | `market` |
| `stock_item_id` | set | always null |
| Writes a movement | yes, `used` | **no** |
| Vendor and cost | from the shelf | **required** |

A market purchase is never modelled as an instant stock-in followed by a
stock-out. Verified directly: adding one leaves the movement count unchanged
and its `stock_item_id` null.

Market parts now require **vendor and cost**, enforced by a `superRefine`
after the discriminated union so the object schemas stay `.extend()`-able for
the update variant. Neither can be reconstructed afterwards, and without a
cost the margin silently reads high.

## The ledger is the truth

`stock_movements` is the record; `qty_on_hand` is a cache maintained in the
same transaction as every movement. Nothing writes the cache any other way —
`updateStockItem` deliberately omits the column, and the item form says so on
screen.

That means "why is the count wrong" always has an answer:

```
npm run stock:verify          recompute every quantity from its movements
npm run stock:verify -- --fix write an adjustment movement for each mismatch
```

Even the fix goes through the ledger, so the correction is as visible as
anything else that moved.

**Corrections never edit history.** Changing a quantity on a job line writes
the difference; deleting a line writes a `return`. The original `used`
movements stay exactly as they were — checked explicitly.

## Negative stock is allowed

A hard block would be the wrong call: the part is already in the mechanic's
hand, and refusing to record it makes the job card a lie. The entry row warns
and saves anyway; the stock screen shows the row in red and sorts it to the
top; `stockLevel()` classifies it. The shelf count is what is wrong, not the
job.

There is deliberately **no check constraint** on `qty_on_hand` for this
reason. The constraints that do exist are on movements: a delta of zero is
refused, and a `purchase` must be inbound.

## Margin, and where it must never appear

```
revenue     = Σ line totals
parts cost  = Σ (cost × qty) over parts only
gross margin = revenue − parts cost
```

Labour carries no cost. The workshop does not track mechanic hours, and
inventing an hourly rate would produce a confident wrong number — so the
panel says, on screen, that this is not net profit. It also counts parts with
no cost recorded, because those flatter the figure.

Margin appears on the job card and the internal invoice page. It appears
**nowhere** the customer can reach, and that is structural rather than
careful: `invoice_lines` has no cost column at all, so there is nothing to
leak into the snapshot, the public HTML view or the PDF.

Tested with a marker: one part's cost was set to a distinctive 133337 paisa
and the public page and PDF were searched for it. Comparing every cost against
the page would be useless — a cost of Rs 2,000 legitimately matches a *price*
of Rs 2,000 elsewhere on the same invoice, which is exactly the false positive
the first version of that test produced.

## Verification

| Suite | Covers |
|---|---|
| `npm test` | 142 unit tests (42 new: rounding, levels, compensation, margin) |
| `scripts/verify-phase4.ts` | 26 database checks |
| `npm run stock:verify` | reconciliation, 0 mismatches after a mixed run |
| Playwright (ad hoc) | 39 browser checks |

## One thing worth knowing

`roundQty` nudges by an epsilon before rounding. Without it `1.005` rounds
*down*, because it is stored as `1.00499999…` — and a litre quietly going
missing from the ledger is not a surprise worth keeping.

The ledger helpers live in `lib/stock-ledger.ts`, not in the `"use server"`
module: every export of a server-action file becomes a network-callable
endpoint, and these take a transaction handle.

## Seeding

```bash
npm run db:seed -- --reset
```

Adds 14 shelf items with opening purchases, and about half the parts on job
cards now come off the shelf through real `used` movements. The seed leaves
one item negative and two at reorder level on purpose, so the alerts and the
red row have something to show.

**Your Supabase database has the Phase 4 schema but no stock.** Run the seed
against it if you want demo data.

## Deliberately not done

No suppliers table, no purchase orders, no barcodes, no FIFO or
weighted-average valuation, no stock transfers, no expiry tracking. No labour
cost or mechanic hourly rate. A job card is never blocked because stock is
insufficient.
