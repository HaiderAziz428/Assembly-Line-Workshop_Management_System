# Phase 2 — implementation notes

Job cards, the shop-floor board, line items, and the vehicle service history.

## What shipped

**Tables** — `job_cards`, `job_items` (migration `0004`), plus `job_no_seq`,
the partial status index and a trigram index on item descriptions (`0005`).

**Job numbering** comes from `nextval('job_no_seq')` read *inside* the same
transaction as the insert. Verified with 30 genuinely parallel inserts on a
20-connection pool: 30 unique, contiguous numbers, and the unique index
refuses a duplicate outright. `count(*) + 1` would have collided.

**Status lifecycle** is a lookup table and two guards in `lib/jobs.ts`, not a
state machine library — the library would be more code than the rules.
`delivered` and `cancelled` are terminal; `in_progress` needs a diagnosis or a
line item behind it; cancelling needs a reason, which is appended to notes.

**`line_total_paisa` is computed on the server and stored**, never sent by the
UI, and recomputed on every edit. `qty` carries two decimals (half an hour of
labour, 2.5 litres of oil), so the multiplication rounds to a whole paisa
before the discount comes off, and a line can never go negative.

**The board** shows the four active statuses; delivered and cancelled live
under History. Overdue means promised in the past and not yet ready — the
tile turns red and a banner counts them. Status moves through a dropdown, not
drag-and-drop: on a phone a drag misfires and a two-tap select does not.

**Line entry** is one always-open row. Type, Tab across, Enter saves and puts
the cursor back in Description for the next line. Descriptions and vendors
autocomplete from what has actually been typed before.

## The parts model

A part must declare `stock` or `market`; labour must not. That is enforced by
a Zod discriminated union rather than a pile of optional fields, because the
two shapes share a row but not their rules.

Market parts capture **vendor** and **cost** now, even though nothing uses
cost until Phase 4. Cost cannot be reconstructed after the fact — nobody
remembers in March what a bearing cost in August.

## Print view

`/jobs/[id]/print` is one A4 page with tick boxes, ruled space for the
mechanic's notes and three signature lines — and **no prices**. That sheet
goes to the bay, and a price list in the bay invites arguments nobody at the
counter is there to have. Measured at 697px against roughly 1010px of usable
A4 height, so it fits with room for a long complaint.

The `@media print` block in `globals.css` strips the sidebar and app header,
since the sheet renders inside the authenticated shell.

## Verification

| Suite | Covers |
|---|---|
| `npm test` | 68 unit tests — 27 of them the lifecycle and line arithmetic |
| `scripts/verify-phase2.ts` | 27 database checks, including 25 parallel inserts |
| Playwright (ad hoc) | 38 browser checks |

Notable measurements:

```
six line items, keyboard only     3.2s   (target: under 60s)
print sheet height                697px  (A4 usable: ~1010px)
job numbers under 25 parallel     25 unique, contiguous
```

## Two things fixed while verifying

**`--reset` could only run once.** It deleted vehicles while job cards still
referenced them. It now deletes children first and restarts `job_no_seq`, so
job numbers restart with the data they belong to.

**The seed gave every job its own car**, which meant no vehicle had a service
history — the thing this phase exists to show. Jobs are now concentrated on a
dozen vehicles, so cars come back the way real ones do.

## Seeding

```bash
npm run db:seed -- --reset   # 34 job cards across every status
```

Something in every board column, five overdue, 22 delivered behind them, one
cancelled with a reason, and roughly 100 line items split between labour,
stock parts and market parts with vendors and costs.

**Your Supabase database has the Phase 2 schema but no job cards** — the
migrations ran, the demo data did not. Run the seed against it if you want
something to click through.

## Deliberately not done

No invoices, payments, PDFs or WhatsApp sending. No stock decrement — Phase 4
owns that, and a part here is still free text plus a price. No time tracking,
no mechanic commission, no photo upload, and no drag-and-drop on the board.
