# Phase 6 — implementation notes

Service reminders, intake photos, settings, backup, and the hardening pass.

## Reminders are offered, never created

The rules know an oil change is due in 5,000 km. The mechanic knows *this*
Corolla is a taxi doing 400 km a day and wants it back in two months.

So delivering a job card opens a dialog listing what the rules matched, with
every date and odometer target editable and every row untickable. Nothing
is written until somebody presses Add. A list that fills itself silently is a
list nobody reads, and a reminder the workshop does not believe is worse than
no reminder — it trains them to ignore the screen.

`suggestRemindersForJob` only reads. There is a verification check asserting
it contains no `.insert(` at all, because the day that changes is the day the
confirmation step becomes decoration.

One reminder per *rule*, not per matching line: a job listing "Engine oil",
"Oil filter" and "OIL CHANGE 5W30" offers one oil change, not three. A car
that already has an open oil change is not offered another.

## Due means either, not both

```
due  =  the date has passed
     OR the latest odometer is within 500 km of the target
```

Not both, because the two catch different customers. A taxi reaches 5,000 km
long before six months are up. A car that sits in a garage reaches six months
without turning a wheel. The workshop wants to hear about both.

The odometer only changes when the car next visits, so a car that has
vanished can only ever trigger on **date** — and that is exactly the customer
worth chasing. There is a test named for it.

The reading used is the **highest** ever recorded for that vehicle, not the
most recent. Odometers are typed by hand and a slipped digit should not make
a car appear to have travelled backwards.

## Nothing is sent

No cron, no queue, no WhatsApp Business API. A person opens `/reminders`,
reads the list, and taps a `wa.me` link that opens the message already typed.

Automated messaging needs a Business API account, costs money per message,
and gets the workshop's own number reported as spam — which would cost them
the number they print on every invoice. The screen says this in one sentence
so nobody sits waiting for messages that are never coming.

The message is Urdu in Latin script, because the person reading it on their
phone is a Multan car owner.

## Photos: the compression is the point

A phone camera produces a 6MB file. Four of those at intake is 24MB before a
single car has been worked on, and the workshop is on mobile data.

The browser resizes to 1600px on the long edge and re-encodes at JPEG
quality 80 before anything is uploaded. Measured on a real 4000×3000
photograph: **6.06 MB in, 655 KB out**, and a scratch is still perfectly
legible.

`createImageBitmap` with `imageOrientation: "from-image"` rather than an
`<img>` and an object URL — it decodes off the main thread so picking four
photos does not freeze the phone, and it honours the EXIF orientation flag.
Without that, a portrait photo from a phone arrives on its side.

The size and type limits are re-checked on the server. A client-side limit is
a courtesy, not a control.

### Where they live

Never in Postgres. A `storage.ts` adapter writes to Vercel Blob when
`BLOB_READ_WRITE_TOKEN` is set and to local disk otherwise — chosen by the
token, not by `NODE_ENV`, so a developer with a token exercises the real
thing and a production deploy without one fails loudly instead of writing to
a disk that vanishes on the next deploy.

**To finish this on Vercel:** add a Blob store to the project and Vercel sets
`BLOB_READ_WRITE_TOKEN` for you. Until then, production uploads will fail —
deliberately, and with a clear message, rather than appearing to work.

### Private

Photos are pictures of customers' cars with their plates showing. They are
behind auth, absent from the invoice PDF, and absent from the public invoice
link — all three are verified, not assumed. The local driver serves them from
`/api/photos/...`, which checks the session *and* that the key matches a row
in `vehicle_photos`, so a stray file left by a failed write is unfetchable.

## Settings

One row, `id` fixed at 1 by a check constraint. Not key/value: the settings
are a closed set, and a typed row makes a mistyped key a compile error rather
than a silently missing workshop address on every invoice.

**Every column is nullable, and null means "use the code default."** An empty
`app_settings` table is a working configuration that prints correct invoices
from the details on the physical pad. The defaults never stop being the
fallback.

Tax is stored in **basis points** — 17.5% is `1750`. A float here puts
`0.30000000000000004` rupees on an invoice.

The invoice prefix applies from now on. It never rewrites an existing
`invoice_no`: that number is on paper in a customer's hand, and the Phase 3
immutability trigger would refuse anyway.

### Expense categories, revisited

Phase 5 fixed the category list in code, on the grounds that free text
becomes "Rent", "rent" and "RENT " inside a month. That reasoning was about
free text *per expense*, and it still holds — the expense form is still a
picker, never a text box.

What changed is that the list itself is now curated in Settings. A category
carries a **slug generated once at creation and never re-derived from its
label**, so renaming "Fuel" to "Fuel and oil" does not orphan a year of
expenses. Removing a category leaves past expenses attached to it and the
reports still name them.

## Backup

`npm run backup` — `pg_dump` in custom format into `./backups`, using a local
client if there is one and a `postgres:17` container otherwise. Most Windows
machines have Docker and no Postgres client, and telling the owner to install
a database server so they can back one up is how a backup routine never gets
run.

`npm run backup:verify` is the restore drill, automated: newest dump into a
throwaway container, row counts for all 14 tables compared against live, the
total invoiced value compared to the paisa, container deleted. The live
database is never touched.

Verified against 10,024 invoices: every table matched, and the invoiced total
matched exactly at 7,009,620,000 paisa.

This exists because **a backup that has never been restored is not a backup**
— it is a file of about the right size. The failure modes are quiet: a dump
by an older `pg_dump`, a dump of the wrong database, a dump truncated by a
full disk. All three look fine until the day it matters.

`/settings/export` is a different thing and says so: every table as CSV in a
ZIP, raw values, readable in five years when this app is gone. Not
restorable, not a backup.

## Hardening

### Every Server Action is an endpoint

`npm run audit:actions` walks `lib/actions/` and fails if any exported
function does not authenticate, or takes input without a Zod schema. It found
**33 gaps**, including one that mattered: `getInvoiceMargin` had no auth check
at all and would have served cost and profit to anyone who asked.

The rest were read-only queries that "obviously" did not need validating.
They did. Every export of a `"use server"` module is a public HTTP endpoint —
not a function the UI happens to call — and TypeScript's types are gone by
the time the request arrives. A caller could POST a ten-megabyte string to
`search`.

All 85 now pass. The allowlists in the audit carry a written reason each,
because an allowlist without reasons is where the next hole hides.

### Errors and loading

`error.tsx` and `loading.tsx` on all 11 route segments, `not-found.tsx` on the
six that take an id, plus a root `not-found` and a `global-error` that brings
its own `<html>` and inline styles for the case where the stylesheet is what
failed.

No stack traces. The person at the counter holding a customer's keys cannot
act on "Cannot read properties of undefined" — they need to know it was not
their fault, that nothing was lost, and which button to press. The error
digest is shown because it is a hash that leaks nothing and makes the server
log findable.

### Roles, as groundwork only

`requireRole` is applied to voids, deletes, settings and photo deletion —
never to anything the counter needs during a normal day. The shared login is
an `owner`, so **every check passes today and nothing behaves differently**.
The point is that when a second person gets an account, the destructive
actions are already guarded and nobody has to remember which ones they were.

### Performance

`npm run perf` runs the ten queries the workshop actually waits on and fails
if any misses its budget. Against **10,024 invoices, 8,018 payments, 25,060
vehicles and 1,204 reminders**:

| | | budget |
|---|---|---|
| search by phone | 4.2ms | 150ms |
| search by registration | 1.5ms | 150ms |
| search by name (trigram) | 9.7ms | 150ms |
| job board | 2.0ms | 300ms |
| dashboard — collected this week | 14.4ms | 300ms |
| dashboard — outstanding | 2.7ms | 300ms |
| invoice list | 11.6ms | 300ms |
| revenue by day, one year | 22.6ms | 500ms |
| receivables ageing | 5.8ms | 500ms |
| open reminders | 24.5ms | 300ms |

No index needed adding. The ones from Phases 1–5 were already the right ones,
which is the useful result — it was measured rather than assumed.

### Accessibility

A skip link as the first tab stop, because reaching the job card form
otherwise means tabbing the whole sidebar on every page — which is how
"keyboard accessible" ends up technically true and practically unusable. Focus
rings on the nine raw `<select>` elements that had none. Every input labelled.

Overdue is never amber alone: it carries a warning icon and the words "3 days
overdue".

### What the browser suite caught

Three real things, none of which unit tests could have found:

- **`size="sm"` is `h-7` — a 28px tap target.** Every action on a reminder
  row used it, and this screen is used standing at the counter on a phone.
  Now 40px below `sm:`, compact again once there is a pointer. The header's
  Sign out button had the same problem since Phase 0.
- **The reminder list silently dropped its Upcoming group.** Sorted
  soonest-first, the row cap eats Upcoming before anything else, so a
  workshop with a long overdue backlog would watch that section vanish with
  no way to know why. The cap is now 1,000 and the page says when it bites.
- **The export used Drizzle's camelCase property names.** These files exist
  to outlive the application — in five years the reader has the schema, not
  this codebase, so `total_paisa` is worth more than `totalPaisa`. The
  README inside the ZIP already described snake_case, so it was also just
  wrong.

## Bugs found and fixed on the way

- **`asc(sql\`… nulls last\`)`** renders as `due_date nulls last asc` — a
  syntax error. The whole ordering has to be one fragment.
- **The seed's invoice step selected every delivered job**, including
  already-invoiced ones, so a second `--volume` run died on
  `invoices_job_card_unique` after the rows had landed. Now excludes them and
  is re-runnable.
- **A dialog seeded from a prop via `useState`** stayed empty, because the
  initialiser runs once and the component was mounted before the suggestions
  arrived. Mounted on demand instead.
- **`expenses.category` was typed as a union** and had to widen to `text`
  once the list became editable data rather than code.

## Test false positives corrected rather than "fixed"

- `innerText` does not include input `value` attributes, so the reminder
  rules looked absent when they were on screen and editable.
- `/margin/i` against the PDF source matches `marginTop` in the stylesheet.
  Narrowed to the actual domain fields.
- A `page.on("request")` byte count saw nothing, because a Server Action's
  multipart body is not exposed as a post-data buffer. The stored file is the
  honest measurement, and it is the one in the acceptance criteria.
- Every content assertion started reading the **loading skeleton**, because
  adding `loading.tsx` everywhere means navigation now settles before the
  page does. The harness waits for `aria-busy` to clear.
- `notFound()` returns a 200 status line when the response has already begun
  streaming. The person still sees the not-found page, which is what the
  criterion is actually about, so the check asserts the page rather than the
  status.
- An inline link inside a sentence is line-height tall by definition and is
  not a tap target; so is an `sr-only` skip link. Both were counted as
  failures until the check learned the difference.
- A check I invented — that the new-job form autofocuses its first field —
  failed because the form does not do that and nothing says it should. The
  check was wrong, so the check went.

## One thing left open

The app carries a new `statement_timeout` of 15 seconds on its database
connection. It was added because a query that hangs forever takes the whole
instance down — `max: 1` means one stuck query blocks every other request,
including the sign-in that would let somebody look at what is wrong.

That setting came out of chasing an intermittent stall against the Supabase
pooler during this session. The honest account of what was and was not
established:

- **Not the SQL.** Every query the affected screen runs was timed directly
  against Supabase — 66–75ms, five runs, no locks held on the table.
- **Not the page.** Requested on its own after a fresh sign-in, the screen
  rendered against Supabase in 96ms with all fourteen items and the three
  needing reorder.
- **Reproducible only in sequence.** It stalled only after several other
  screens had been visited first, and once it stalled the instance stopped
  answering anything until it was restarted.
- **The pooler was itself unstable.** A plain `select count(*) from users`
  from a standalone script returned `canceling statement due to statement
  timeout` at one point and 69ms a minute later.

Raising the pool above one connection was tried. The result was not
reproducible in either direction while the pooler was flapping, so it was
reverted rather than shipped on the strength of a coin flip. `max: 1` is the
value that has run since Phase 0.

**If this recurs in daily use**, the thing to try first is raising `max` to
3 in `lib/db/index.ts` — through Supabase's *transaction* pooler a handful
of client connections is cheap, and head-of-line blocking on a single
connection is the most likely explanation for what was seen. Check the
Supabase dashboard's pooler health at the same time.

Everything else in this phase was verified end to end against PostgreSQL 17:
56 browser checks, 43 database checks, 196 unit tests, all ten performance
budgets. The Supabase database has all sixteen tables and the three starting
reminder rules; the migrations applied cleanly.

## Deliberately not done

No automated WhatsApp or SMS. No customer portal or login. No appointment
booking. No multi-branch. No native app. No AI. No real-time collaboration.

---

The system is now complete for the workshop's actual needs. Run it daily for
a month and let real friction decide what comes next — the likely honest
answers, in order, are real roles once a second person uses it, an Urdu
interface for the counter screens, thermal receipt printing alongside the A4
invoice, and mechanic commission tracking if the workshop moves to that
model. None of them should be started on a hunch.
