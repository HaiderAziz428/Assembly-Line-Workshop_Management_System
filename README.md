# Assembly Line — Workshop Management System

Internal software for **Assembly Line Car Workshop**, Multan Public School Road, Multan.

Built and shipped in phases. Each `phase-N.md` is a self-contained brief. Work through them
in order. **Do not start a phase until the previous one meets its acceptance criteria.**

---

## What this system is for

A car arrives. A **job card** is opened. Work and parts are added to it. It becomes an
**invoice**. The invoice gets paid, sometimes in instalments. Everything else in this system —
customer records, vehicle history, stock, revenue reports — is a different view of that one
chain of events.

The single most important user story:

> The counter staff types a phone number or a registration plate and immediately sees that
> car, everything ever done to it, what it cost, and whether anything is still owed.

If a design decision makes that story slower, it is the wrong decision.

---

## Phases

| Phase | Title | Delivers |
|---|---|---|
| 0 | Foundation | Repo, TypeScript, Postgres, Drizzle, auth, layout shell, deploy |
| 1 | Customers & Vehicles | Records, ownership history, universal search |
| 2 | Job Cards | Lifecycle, shop-floor board, line items, vehicle history timeline |
| 3 | Invoices & Payments | Immutable invoices, partial payments, receivables, PDF, WhatsApp |
| 4 | Parts & Margin | Stock consumables, market purchases, cost vs price, margin per job |
| 5 | Money | Expenses, daily/weekly/monthly revenue and profit dashboard |
| 6 | Retention & Hardening | Service reminders, intake photos, backup/export, polish |

---

## Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router), TypeScript `strict` | One codebase, front and back |
| Mutations | Server Actions | No REST layer needed for a single-tenant internal app |
| Database | PostgreSQL (Neon or Supabase) | Relational data, real transactions |
| ORM | Drizzle ORM + `postgres-js` | SQL-shaped, fast cold starts, typed migrations |
| Validation | Zod | One schema shared by form and server |
| UI | Tailwind + shadcn/ui | Don't hand-build components |
| Auth | Auth.js (Credentials) + bcrypt | Single login now, roles later without rework |
| PDF | `@react-pdf/renderer` | Pure Node, no headless Chrome, works on Vercel |
| Files | Vercel Blob (or Cloudflare R2) | Phase 6 only |
| Dates | `date-fns` + `date-fns-tz` | See timezone rule below |

> **Install current versions.** Do not pin versions from memory — run
> `npm view <pkg> version` and read the current docs for Next.js, Auth.js, Drizzle and
> Tailwind before scaffolding. Their APIs have changed significantly between majors.

---

## Non-negotiable conventions

These apply to every phase. Violating them causes damage that is expensive to unwind.

### 1. Money is integers, in paisa

Never `float`, never `number` for currency, never `numeric` juggled in JS.

```ts
// db: bigint. app: number of paisa. Rs. 1,250.50 -> 125050
export const toPaisa = (rupees: string | number): number =>
  Math.round(Number(rupees) * 100);

export const formatPKR = (paisa: number): string =>
  new Intl.NumberFormat("en-PK", {
    style: "currency", currency: "PKR", minimumFractionDigits: 0
  }).format(paisa / 100);
```

Every currency column is named with a `_paisa` suffix so a mistake is visible in review.

### 2. Timezone is Asia/Karachi, always

The server runs in UTC. Reports are read by a person standing in Multan. "Today's revenue"
must mean the calendar day in Pakistan, not in UTC. Store all timestamps as `timestamptz`.
Convert at the boundary of any report query — never rely on the server's local time.

Pakistan is UTC+5 with no daylight saving.

### 3. Phone numbers and registrations are normalised

People type `0322 4188020`, `+92 322 4188020`, `03224188020`. These are the same customer.
Same for `MNA-1234`, `mna 1234`, `MNA1234`.

Store the raw input for display **and** a normalised column for lookup and uniqueness.
Normalise on write, never on read.

```ts
// 03224188020 / +923224188020 / 0322-418-8020  ->  923224188020
export const normalisePhone = (raw: string): string => {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("92")) return d;
  if (d.startsWith("0"))  return "92" + d.slice(1);
  return d;
};

// "mna 1234" -> "MNA1234"
export const normaliseReg = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
```

### 4. Issued invoices are immutable

Once an invoice is issued it is never edited. Its line items are **copied** into
`invoice_lines`, not referenced from `job_items`, so later edits to the job card cannot
retroactively change a document the customer already has.

To correct a mistake: void the invoice (status `void`, with a reason) and issue a new one.
Payments are append-only. This is what makes your numbering trustworthy.

### 5. Soft delete, never hard delete

Business records get `deleted_at timestamptz`. Filter it out in queries. A customer record
deleted by accident takes their entire vehicle history with it.

### 6. Every table has

`id` (uuid, `gen_random_uuid()`), `created_at`, `updated_at` (both `timestamptz not null default now()`).

### 7. Validate on the server

Zod schemas live in `lib/validation/` and are imported by both the form and the Server Action.
Client validation is a convenience; the server one is the real gate.

---

## Roles

There are two kinds of account. `owner` is the admin; `employee` is the workers' portal.
The admin adds employees at `/staff`, and each one gets their own login.

| | Admin | Employee |
|---|---|---|
| Job cards, line items, status, photos, customers, vehicles, reminders, search | Yes | Yes |
| Issue the invoice for a job, record its payment | Yes | Yes |
| Prices on one job, one customer's unpaid balance | Yes | Yes |
| Dashboard, reports, expenses, stock screens, invoice list, staff, settings | Yes | No |
| Part costs, margin, job totals in lists and history | Yes | No |
| Void invoices, delete records | Yes | No |

`lib/permissions.ts` says who may see which screen. The enforcement is on the server, in
`lib/auth-guard.ts` and each Server Action. `npm run audit:actions` fails if an admin-only
action stops checking the role. The role and account status are read from the database on
every request, so switching off an employee takes effect on their next click.

---

## English and Urdu

English is the default. The اردو button in the header and on the sign-in page switches the staff
screens to Urdu and right-to-left, and each device remembers its own choice in a cookie.

- The English text in the code is also the lookup key: `t("Save changes")` on the server via
  `getT()`, in the browser via `useT()`. Urdu lives in `lib/i18n/ur.ts`.
- A sentence with a value inside it stays whole so Urdu can reorder it: `t("Edit {0}", name)`, or
  `rich(t("Nothing matches {0}."), <b>{q}</b>)` when it contains an element.
- Use logical classes in new code (`ms-`, `pe-`, `text-end`, `start-`), or the layout will not flip.
- `npm run audit:i18n` fails if any screen text has no Urdu entry.

The invoice PDF, the customer's public invoice link and WhatsApp messages stay in English.

---

## Repository layout

```
app/
  (auth)/login/
  (app)/                     # authenticated shell: sidebar + header
    dashboard/
    search/
    customers/[id]/
    vehicles/[id]/
    jobs/[id]/
    invoices/[id]/
    stock/
    expenses/
    reports/
    settings/
  api/
    invoice/[token]/         # public, tokenised invoice view
components/
  ui/                        # shadcn
  domain/                    # JobCardBoard, VehicleTimeline, MoneyInput…
lib/
  db/
    schema.ts                # drizzle tables
    index.ts                 # client
  validation/
  money.ts
  phone.ts
  dates.ts
  actions/                   # server actions grouped by domain
drizzle/                     # generated migrations
docs/                        # these phase files
```

---

## Full schema reference

Built up across phases. Each phase brief states which tables it adds — **do not create tables
ahead of their phase**, but design nothing that contradicts this.

**Phase 1** — `users`, `customers`, `vehicles`, `vehicle_owner_history`
**Phase 2** — `job_cards`, `job_items`
**Phase 3** — `invoices`, `invoice_lines`, `payments`
**Phase 4** — `stock_items`, `stock_movements`
**Phase 5** — `expenses`
**Phase 6** — `reminders`, `vehicle_photos`

### Enumerations

```
job_status      received | in_progress | awaiting_parts | ready | delivered | cancelled
item_kind       labour | part
part_source     stock | market
invoice_status  unpaid | partial | paid | void
payment_method  cash | bank | easypaisa | jazzcash | card | other
movement_reason purchase | used | adjustment | return
reminder_type   service | inspection | custom
```

### The parts model — read this before Phase 2

The workshop handles parts in two ways and they must not be forced into one shape.

**From stock** (`part_source = 'stock'`) — oil, filters, plugs, and other consumables kept on
the shelf in small quantities. Selecting one on a job card decrements stock and writes a
`stock_movements` row. Low quantities raise a reorder flag.

**From market** (`part_source = 'market'`) — the worker goes out and buys the part for this
specific job. It never enters stock. It records what was paid (`cost_paisa`), what the
customer is charged (`unit_price_paisa`), and which shop it came from (`vendor`).

The same `job_items` row shape serves both; `part_source` selects the behaviour. Most workshop
software models only inventory, which forces market purchases to be faked as instant
stock-in/stock-out. Do not do that — it destroys both the stock figures and the margin figures.

---

## Backup and restore

The workshop's entire history lives in this database — every car it has ever touched, every
invoice, every rupee owed. Losing it ends the business's memory.

```bash
npm run backup          # timestamped pg_dump into ./backups
npm run backup:verify   # restore the newest dump and check it
```

`npm run backup` uses a local `pg_dump` if there is one and falls back to a `postgres:17`
container otherwise, so it works on a Windows machine with Docker and no Postgres client
installed. Dumps are in custom format, which `pg_restore` can rebuild into a
differently-named database.

**A backup that has never been restored is not a backup.** `npm run backup:verify` is the
drill, automated: it restores the newest dump into a throwaway container, compares the row
count of every table against the live database, compares the total invoiced value to the
paisa, and then deletes the container. The live database is never touched. Run it after any
change to the schema, and at least once a quarter otherwise.

The quiet failure modes it catches are the ones that matter — a dump taken by an older
`pg_dump`, a dump of the wrong database, a dump truncated by a full disk. All three produce a
plausible file of roughly the right size, and all three are only discovered by restoring.

### Hosted backups

Supabase takes its own daily backups; on the free plan they are kept for 7 days and there is
no point-in-time recovery. **Check the retention on your own project** under Database →
Backups, because it changes with the plan. Those are a second copy, not a copy anyone here
has ever checked — keep running `npm run backup` as well, and keep at least one dump
somewhere that is not the same machine as the workshop PC.

`./backups` is gitignored. Never commit a dump: it is every customer's phone number.

### Exporting, which is not the same thing

`/settings/export` downloads every table as CSV in one ZIP. That is the workshop's data in a
format that outlives this application — if the project is abandoned in five years those files
still open in Excel. It is not restorable, and it is not a backup.

---

## Operational checks

```bash
npm run audit:actions   # every Server Action authenticates and validates
npm run perf            # the ten queries the workshop waits on, against real volume
npm run stock:verify    # stock quantities against the movement ledger
npm run verify:phase6   # Phase 6 acceptance criteria
```

`npm run perf` fails if search exceeds 150ms, the dashboard 300ms, or a report 500ms. Pass
`--explain` to print the query plans.

---

## Definition of done, every phase

- [ ] `npm run build` passes with zero TypeScript errors, `strict` on
- [ ] `npm run lint` clean
- [ ] Migrations run forward on an empty database
- [ ] Seed script produces usable demo data
- [ ] Every new Server Action validates its input with Zod (`npm run audit:actions`)
- [ ] Every route segment has an `error.tsx` and a `loading.tsx`; no stack trace is reachable
- [ ] Every list view works on a 390px-wide screen (staff use a phone at the counter)
- [ ] Colour is never the only signal — overdue needs an icon or words as well
- [ ] No currency stored or computed as a float
- [ ] Acceptance criteria in the phase file all verified by hand

---

## Out of scope for the whole project

Do not build these, and do not leave hooks for them:

Double-entry accounting · multi-branch or multi-tenant · a native mobile app · SMS gateway
integration · offline-first sync · customer self-service portal · appointment booking ·
supplier purchase orders · payroll.

The workshop has one location and one person running the software. Every item above is a
project in its own right and will consume this one.
