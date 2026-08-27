# Phase 1 — implementation notes

Customers, vehicles, ownership history and universal search.

## What shipped

**Tables** — `customers`, `vehicles`, `vehicle_owner_history`, in migrations
`0002` and `0003`.

Migration `0003` is hand-written because drizzle-kit's schema DSL cannot
express either of the index kinds this phase needs:

- **partial uniques** (`WHERE deleted_at IS NULL`) on `phone_normalised` and
  `registration_normalised`, so a soft-deleted customer does not block
  re-registering their number
- **trigram GIN** indexes on `customers.name` and `vehicles.chassis_no`

**Universal search** — `lib/search.ts` classifies the query, `lib/actions/search.ts`
runs every applicable branch in parallel and merges the results.

```
7+ digits              → exact phone, on phone_normalised and alt_phone_normalised
letters+digits, <12    → exact registration, then prefix
always                 → trigram similarity on name, prefix on chassis
```

A matched customer's cars are pulled in too and inherit the owner's rank, so
typing a phone number surfaces the *vehicle* first — that is what the counter
is actually reaching for.

Ranking is in `RANK`: exact phone 100, exact registration 90, prefix
registration 70, chassis prefix 50, name similarity scaled to at most 60. An
exact plate can never sit below a loose name match.

**Screens** — `/customers` (list, paginated), `/customers/new`,
`/customers/[id]`, `/customers/[id]/edit`, `/vehicles/new`, `/vehicles/[id]`,
`/vehicles/[id]/edit`, `/vehicles/[id]/transfer`. Search is in the header of
every page, on its own full-width row under 768px.

## Two bugs worth remembering

**1. `= any(${array}::uuid[])` does not work in Drizzle.** Drizzle expands a JS
array into individual placeholders, so the SQL became `($1,$2,$3)::uuid[]` — a
row constructor cast to an array type. Every search that matched a customer
500'd. Use `inArray()`.

**2. A correlated subquery silently returned 0 for everyone.** This:

```ts
sql`(select count(*)::int from ${vehicles} v
     where v.customer_id = ${customers.id} ...)`
```

renders `${customers.id}` as a bare `"id"`, which the subquery resolves against
`vehicles` — comparing each vehicle to its own id. No error, just "0 vehicles"
on every customer. Write the outer column as `${customers}.id`.

The second one is the dangerous shape: wrong answers, no exception. There is
now a check in `scripts/verify-phase1.ts` comparing the correlated count
against a direct one.

Search also degrades to a message instead of unmounting if the action throws —
it sits in the header of every page, so it must not be able to take the app
down with it.

## Verification

Three suites, all green:

| Suite | What it covers |
|---|---|
| `npm test` | 41 unit tests — money, phone, dates, validation, query classification |
| `scripts/verify-phase1.ts` | 17 database checks against real data |
| Playwright (ad hoc) | 24 UI checks + 11 transfer checks |

Measured on 2,040 customers and 5,060 vehicles:

```
phone branch          median  3.2ms
registration branch   median  4.7ms
name branch           median  7.4ms
full merged search           12–18ms
```

The target was 150ms.

## Seeding

```bash
npm run db:seed              # 40 customers, 60 vehicles, 2 recorded transfers
npm run db:seed -- --volume  # + 2,000 customers and 5,000 vehicles
npm run db:seed -- --reset   # clear demo data and rebuild
```

The generator is seeded with a fixed value, so a re-seed produces identical
data — chasing a search bug against data that changes every run wastes an
afternoon. Two anchors exist for testing: customer **Ali Raza · 0322-418 8020**
and vehicle **MNA-1234 · Toyota Corolla 2019**.

`--volume` works on top of existing data; it no longer requires an empty
database.

**Your Supabase database has the schema and your login, but no demo data.** I
deliberately did not write 2,000 fake customers into your production database.
Run `npm run db:seed` against it if you want them, and `--reset` to clear them
again.

## Deliberately not done

No job cards, invoices, prices or PDFs. No fixed list of car makes and models —
make and model are free text with autocomplete drawn from what has actually
been entered, because a hardcoded list would be wrong within a month. No bulk
import. No customer type or membership tier.
