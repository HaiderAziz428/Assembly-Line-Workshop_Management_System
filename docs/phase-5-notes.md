# Phase 5 — implementation notes

Expenses, the reporting engine, profit, receivables and the dashboard.

## Collected and Invoiced are never mixed

| | Means | Answers |
|---|---|---|
| **Invoiced** | value of invoices issued in the period, paid or not | how much work the workshop did |
| **Collected** | payments received in the period, whenever invoiced | how much money came in |

They diverge by exactly as much udhaar as exists. Every screen says which one
it is showing, and the toggle carries a one-line explanation rather than just
a label. Collected is the default, because that is what pays the rent.

Voided invoices are excluded from both, and so are payments against them.
Verified: an invoice issued 20 July and half-paid in each of July and August
counts wholly as July's *work* and splits across two months of *cash*.

## The timezone, done in SQL

Every boundary is a calendar day in Asia/Karachi, cast inside the query:

```sql
(received_at at time zone 'Asia/Karachi')::date
```

No `new Date()` boundary ever reaches a query. `lib/periods.ts` works in
`yyyy-MM-dd` strings and shifts them arithmetically, so a local Date never
gets a chance to be wrong.

Checked at the edges: 22:30 UTC lands on the **next** Pakistani day, 19:00
UTC already has (PK is UTC+5, no DST), 18:59:59 has not, and a payment at
20:00 UTC on 31 July counts in August. Both as raw SQL and with a real
payment row inserted and queried back.

Weeks run Monday to Sunday. A month compares against the **previous calendar
month**, not "31 days ago" — otherwise February is permanently down against
January.

## Profit, and saying what it means

```
revenue      = collected in period          (or invoiced, per the toggle)
parts cost   = Σ (cost × qty) on parts, from invoices issued in the period
gross profit = revenue − parts cost
expenses     = Σ expenses where spent_on in the period
net profit   = gross profit − expenses
```

Three things are stated on screen rather than left to be assumed:

1. Labour has no direct cost, so this is not a fully costed figure.
2. When the basis is Collected, parts cost is attributed to the invoice's
   **issue** date. Perfect accrual matching is an accounting project; the
   approximation is named rather than hidden.
3. Parts are costed on the job card and are never expense rows. Recording
   them in both places would halve the apparent profit — there is a check
   for it, and `expenses` has no column that could link to a job or a part.

The category list is fixed in code. Free text becomes "Rent", "rent" and
"RENT " inside a month and the report stops meaning anything.

## Receivables

Bucketed at 7, 30 and 60 days, oldest first, with a WhatsApp reminder that
carries the balance and the customer's own invoice link so they can check it
rather than take our word for the figure. The message is a polite reminder,
not a demand — the workshop has to keep these customers.

## Performance

Nothing is precomputed and there is no materialised view. Six covering
indexes, and a 60-second `unstable_cache` window so refreshing twice does not
re-run the aggregate. Recording an expense calls `updateTag` rather than
`revalidateTag`, so the person who just typed it sees it immediately instead
of a stale figure.

Measured against **2,023 invoices and 1,619 payments**:

```
collected for a month     5ms
invoiced for a year       4ms
receivables ageing        6ms
```

The target was 500ms.

## CSV

Raw values throughout — paisa as integers, dates as ISO, no thousands
separators and no "Rs". An accountant opening this in Excel needs to do
arithmetic on it.

`toCsv` lives in its own module rather than beside the queries: ES imports
are hoisted, so a script that loads `.env.local` on its first line still
evaluates its imports first, and importing it from the query module would
drag the database client — and therefore env validation — into a script that
does not need it.

The report label constants are split out for the same class of reason: a
Client Component importing `BASIS_LABEL` from the query module would pull the
Postgres driver into the browser bundle. That one actually failed the build.

## Verification

| Suite | Covers |
|---|---|
| `npm test` | 172 unit tests (30 new: periods, weeks, comparisons) |
| `scripts/verify-phase5.ts` | 26 database checks including the timezone edges |
| Playwright (ad hoc) | 76 browser checks |

## Seeding

```bash
npm run db:seed -- --reset    # two months of expenses against the demo set
npm run db:seed -- --volume   # + 2,000 invoices, payments, and a year of expenses
```

Demo expenses cover **two** months, not a year, on purpose: the demo set has
22 invoices, and a year of real rent and salaries against that shows a loss
of nine hundred thousand rupees — the profit screen would look broken rather
than illustrative. `--volume` generates the trading volume that makes a full
year of expenses read correctly, and is what the performance figures above
were measured against.

`--volume` is additive and re-runnable: document numbers carry a per-run
token so a second run does not collide with the first.

## Deliberately not done

No double-entry ledger, chart of accounts, balance sheet, tax reporting,
forecasting, per-mechanic profitability, email reports or PDF report exports.
CSV is enough.
