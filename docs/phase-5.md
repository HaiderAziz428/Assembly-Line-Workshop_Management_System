# Phase 5 — Expenses, Revenue & Profit

**Goal:** answer the owner's real questions. What did we make this week? What did we actually
keep? Who owes us money? Is this month better than last?

**Prerequisite:** Phase 4 acceptance criteria all met.

---

## Scope

**In:** expense records, the reporting engine, daily / weekly / monthly revenue, profit,
receivables ageing, the dashboard, CSV export.

**Out:** double-entry accounting, balance sheets, tax filing, forecasting, payroll.

---

## Two numbers that are not the same

Get this distinction right or every report is misleading.

**Invoiced (accrual)** — the value of invoices issued in the period, whether or not the money
arrived. This measures how much work the workshop did.

**Collected (cash)** — the value of payments received in the period, regardless of when the
invoice was issued. This measures how much money came in.

They diverge exactly as much as udhaar exists, which in this business is a lot. Every report
must label which one it is showing. Default the dashboard to **Collected**, because that is
what pays the rent, and offer Invoiced as a toggle.

Voided invoices are excluded from Invoiced. Payments against a voided invoice are excluded
from Collected.

---

## Data model

```ts
expenses
  id             uuid pk
  category       text not null    // rent|salary|utilities|tools|fuel|market_run|misc
  description    text not null
  amount_paisa   bigint not null
  spent_on       date not null    // the date it applies to, not when it was typed
  vendor         text
  note           text
  deleted_at     timestamptz
  created_at, updated_at
```

```sql
create index on expenses (spent_on desc);
create index on expenses (category, spent_on desc);
```

Keep the category list short and fixed in code. A free-text category field turns into
"Rent", "rent", "RENT " within a month and the report becomes useless.

**Parts cost is not an expense row.** It already lives on `job_items.cost_paisa`. Recording it
in both places double-counts and will quietly halve your apparent profit.

---

## Profit

```
revenue        = collected in period            (or invoiced, per toggle)
parts_cost     = Σ (job_items.cost_paisa × qty) on jobs invoiced in period, kind='part'
gross_profit   = revenue − parts_cost
expenses       = Σ expenses.amount_paisa where spent_on in period
net_profit     = gross_profit − expenses
```

State the assumption on screen: labour has no direct cost in this model, so gross profit is
revenue minus parts. Do not silently present a number whose definition the owner does not know.

When the toggle is set to Collected, attribute parts cost to the invoice's issue date, not the
payment date. Say so in a footnote. Perfect accrual matching is an accounting project; this is
a workshop dashboard and being explicit about the approximation is the honest answer.

---

## Timezone — the thing that will bite

Every period boundary is a calendar day in **Asia/Karachi**. A payment at 03:00 Pakistan time
on 12 August is stored as 22:00 UTC on 11 August. Grouping by the UTC date puts it in the
wrong day, and the owner's daily total will not match the cash drawer.

Do the conversion in SQL:

```sql
select
  (received_at at time zone 'Asia/Karachi')::date as day,
  sum(amount_paisa)                                as collected_paisa
from payments p
join invoices i on i.id = p.invoice_id
where i.voided_at is null
  and (p.received_at at time zone 'Asia/Karachi')::date
      between $1 and $2
group by 1
order by 1;
```

Use the helpers from Phase 0 (`startOfDayPK`, `pkDayRange`) on the application side. Never use
`new Date()` boundaries directly in a query.

Write a test that inserts a payment at 22:30 UTC and asserts it lands on the next Pakistani day.

---

## Reports

Route: `/reports`. Period picker: Today · This week · This month · Last month · Custom range.
Weeks run Monday to Sunday.

### Revenue

- Headline: collected, invoiced, outstanding for the period
- Comparison against the previous equivalent period, as a percentage
- Bar chart by day for week views, by day for month views, by month for year views
- Table: date, job count, invoiced, collected, average job value

### Profit

Revenue → parts cost → gross profit → expenses → net profit, laid out as a waterfall of
figures rather than a chart. Expenses broken down by category underneath.

### Receivables ageing

Unpaid and partial invoices bucketed by age: 0–7 days, 8–30, 31–60, 60+. Sorted oldest first.
Each row: customer, phone, invoice number, total, paid, balance, days outstanding, and a
**WhatsApp reminder** button that opens a prefilled polite message with the invoice link.

This screen will pay for the entire project.

### Operations

Jobs by status, average turnaround from `received_at` to `delivered_at`, top ten services by
frequency, top ten customers by spend, busiest weekday.

### Export

Every report exports to CSV with the raw rows, not the rounded display values. The owner or an
accountant will want it in Excel.

---

## Dashboard

`/dashboard` — the landing screen after login. Above the fold on a phone:

```
┌──────────────────────────────┐
│ Today          Rs 24,500     │  collected today
│ This week      Rs 118,200    │  +12% vs last week
├──────────────────────────────┤
│ In the shop         6 cars   │  → /jobs
│ Ready for pickup    2 cars   │
│ Overdue             1 car    │  amber
├──────────────────────────────┤
│ Outstanding    Rs 86,300     │  → receivables
│ 11 unpaid invoices           │
├──────────────────────────────┤
│ Low stock           4 items  │  → /stock/alerts
├──────────────────────────────┤
│ [ + New job card ]           │
└──────────────────────────────┘
```

Every number links to the list behind it. A dashboard figure you cannot click into is a
figure you cannot act on.

---

## Performance

Reports aggregate across every invoice and payment. Precompute nothing yet — with a few
thousand invoices, indexed queries are fast and a materialised view is complexity you do not
need. Add covering indexes and revisit only if a report exceeds 500ms on real data.

```sql
create index on invoices (issued_at) where voided_at is null;
create index on payments  (received_at);
create index on job_items (job_card_id) where kind = 'part';
```

Cache report queries with `unstable_cache` on a 60-second window. The owner refreshing twice
should not re-run a full aggregate.

---

## Screens

`/expenses` — list by month, filter by category, header total, add and edit inline.
`/expenses/new` — category, description, amount, date. Date defaults to today, and must be
editable so last week's receipt can be entered correctly.

`/reports` — tabs for Revenue, Profit, Receivables, Operations.
`/dashboard` — as above.

---

## Server Actions and queries

`lib/actions/expenses.ts` · `lib/reports/`

```
createExpense, updateExpense, softDeleteExpense
getRevenueByDay(from, to)
getRevenueSummary(from, to)        // collected, invoiced, outstanding, comparison
getProfitSummary(from, to)
getReceivablesAgeing()
getOperationsStats(from, to)
getDashboard()
```

Put report SQL in `lib/reports/` as plain parameterised queries. Drizzle's query builder is
good for CRUD; complex aggregates are clearer and faster as SQL.

---

## Acceptance criteria

- [ ] A payment at 22:30 UTC is counted on the correct Pakistani calendar day
- [ ] Collected and Invoiced differ correctly when an invoice is part-paid across two months
- [ ] Voided invoices are excluded from both figures
- [ ] Net profit = collected − parts cost − expenses, verified by hand on seeded data
- [ ] Parts cost is not double-counted as an expense
- [ ] Weekly comparison against the previous week is arithmetically correct
- [ ] Receivables ageing buckets are correct at the 7, 30 and 60 day boundaries
- [ ] The WhatsApp reminder opens a prefilled message with the correct balance and link
- [ ] Every dashboard figure links to the list behind it
- [ ] CSV export contains raw values, not rounded display strings
- [ ] Every report labels whether it is showing Collected or Invoiced
- [ ] Reports complete in under 500ms with 2,000 seeded invoices
- [ ] Dashboard is readable and actionable at 390px without scrolling past the top three cards

---

## Do not do in this phase

No double-entry ledger, no chart of accounts, no balance sheet, no tax reporting, no
forecasting or projections, no per-mechanic profitability, no email reports, no PDF report
exports. CSV is enough.
