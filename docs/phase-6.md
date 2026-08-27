# Phase 6 — Reminders, Photos & Hardening

**Goal:** turn the database into repeat business, protect the workshop against damage
disputes, and make the system safe to depend on.

**Prerequisite:** Phase 5 acceptance criteria all met.

---

## Scope

**In:** service reminders by date and odometer, vehicle intake photos, backup and export,
settings, error handling, performance pass, the groundwork for roles.

**Out:** automated SMS or WhatsApp sending, customer portal, multi-branch, mobile app.

---

## Part A — Service reminders

The highest-return feature in the whole system. A customer who had an oil change 5,000 km ago
is a job waiting to be booked; without a reminder they drift to whoever is nearest.

### Data model

```ts
reminders
  id             uuid pk
  vehicle_id     uuid not null references vehicles(id)
  customer_id    uuid not null references customers(id)
  type           text not null              // service|inspection|custom
  label          text not null              // "Engine oil change"
  due_date       date
  due_odometer   integer
  source_job_id  uuid references job_cards(id)
  completed_at   timestamptz
  dismissed_at   timestamptz
  note           text
  deleted_at     timestamptz
  created_at, updated_at
```

At least one of `due_date` or `due_odometer` must be set — enforce with a check constraint.

### Generating them

When a job card moves to `delivered`, scan its line items against rules in Settings:

```
"oil"    → oil change    due +5,000 km  or +6 months, whichever first
"filter" → filter change due +10,000 km or +12 months
"brake"  → brake check   due +15,000 km or +12 months
```

Match on description text, case-insensitive. Keep the rules as a small editable table in
Settings, not hardcoded — the workshop knows its intervals better than the spec does.

Offer the generated reminders for confirmation on delivery rather than creating them silently.
The mechanic knows whether this particular car needs an earlier check.

Also allow a reminder to be added by hand from the vehicle page.

### Due calculation

A reminder is **due** when either the date has passed, or the vehicle's latest recorded
odometer is within 500 km of `due_odometer`.

The odometer only updates when the car next visits, so a car that has not returned will
trigger on date. That is correct and it is the case you most want to catch.

### Screens

`/reminders` — three groups: Overdue, Due this month, Upcoming. Each row: plate, customer,
what is due, when, and a **WhatsApp** button with a prefilled message.

```
Assalam o Alaikum {name}, Assembly Line se.
Aap ki {make} {model} ({reg}) ka {label} due hai.
Booking ke liye reply karein.
0322 4188020
```

Actions per row: Mark done · Snooze 30 days · Dismiss.

Dashboard card: count due this week, linking through.

**Sending is manual.** No cron job, no automated messaging. A person reviews the list and taps
send. Automated messaging needs a WhatsApp Business API account, costs money, and risks the
number being reported as spam.

---

## Part B — Intake photos

Photograph the car at drop-off. This settles "that scratch was already there" arguments, which
every workshop has and usually loses.

### Data model

```ts
vehicle_photos
  id           uuid pk
  job_card_id  uuid not null references job_cards(id) on delete cascade
  vehicle_id   uuid not null references vehicles(id)
  url          text not null
  kind         text not null default 'intake'   // intake | delivery | damage | other
  caption      text
  created_at
```

### Behaviour

Storage: Vercel Blob or Cloudflare R2. Do not store images in Postgres.

- Upload from the job card page, camera capture on mobile (`capture="environment"`)
- **Compress client-side before upload** — resize to 1600px on the long edge, JPEG quality 80.
  Phone cameras produce 6MB files and the workshop is on mobile data.
- Max 8 photos per job card, 5MB per file after compression, images only
- Thumbnail grid on the job card, tap to open full size
- Suggest four angles at intake (front, rear, both sides) but do not enforce it

Photos are private and behind auth. Never expose them on the public invoice link.

---

## Part C — Backup and export

The workshop's entire history will live in this database. Losing it ends the business's memory.

- `npm run backup` — `pg_dump` to a timestamped file, documented in the README
- Confirm the hosting provider's automatic backups are enabled and note the retention period
- `/settings/export` — full CSV export of customers, vehicles, jobs, invoices, payments, stock,
  expenses, as a ZIP
- Document a **restore drill**: restore into a scratch database and verify. A backup that has
  never been restored is not a backup.

---

## Part D — Settings

`/settings`

- Workshop name, address, phone, logo — used on the invoice PDF, not hardcoded
- Invoice: number prefix, default tax percent, footer note
- Reminder rules table
- Expense categories
- Change password

---

## Part E — Hardening

### Errors
`error.tsx` and `not-found.tsx` at every route segment. No raw stack traces. Every Server
Action returns `{ ok: true, data } | { ok: false, error }` — never throws to the UI.

### Loading
`loading.tsx` with skeletons on every list route. Optimistic updates on status changes and
line item edits.

### Validation
Audit every Server Action for a Zod schema at the top. One unvalidated action is the hole.

### Rate limiting
The public invoice route, by IP.

### Performance
Run `EXPLAIN ANALYZE` on the ten most common queries against seeded volume. Add missing
indexes. Target: search under 150ms, dashboard under 300ms, reports under 500ms.

### Accessibility
Keyboard navigation through job card entry. Focus rings visible. Labels on every input. Colour
never the only signal — overdue needs an icon or text, not just amber.

### Roles groundwork
The `role` column has existed since Phase 0. Add `requireRole(user, roles)` and apply it to
destructive actions only: void invoice, delete records, edit settings, view reports. Leave the
single shared login working exactly as it does. This is preparation, not a feature.

---

## Acceptance criteria

- [ ] Delivering a job with an oil change offers a reminder due at +5,000 km or +6 months
- [ ] Generated reminders are confirmed by the user, not created silently
- [ ] A reminder becomes due on date even if the vehicle has not returned
- [ ] A reminder becomes due when the latest odometer is within 500 km of target
- [ ] A reminder requires at least a date or an odometer, enforced at database level
- [ ] The WhatsApp reminder opens with the correct name, vehicle and service
- [ ] Photos compress client-side; a 6MB camera photo uploads under 800KB
- [ ] Photos are inaccessible without login and absent from the public invoice link
- [ ] `npm run backup` produces a restorable dump, verified by an actual restore
- [ ] CSV export contains every table and opens cleanly in Excel
- [ ] Invoice PDF reads the workshop name and address from Settings
- [ ] Every route has error and loading states; no raw stack trace is reachable
- [ ] Every Server Action validates with Zod
- [ ] Search under 150ms, dashboard under 300ms, reports under 500ms on seeded volume
- [ ] Full job card entry possible by keyboard alone

---

## Do not do in this phase

No automated WhatsApp or SMS sending. No customer login or portal. No appointment booking. No
multi-branch. No native app. No AI features. No real-time collaboration.

---

## After Phase 6

The system is complete for the workshop's actual needs. Resist adding features for a while —
run it daily for a month and let real friction tell you what is next. The most likely honest
answers, in order:

1. Real roles, once a second person uses it
2. Urdu interface for the counter screens
3. Thermal receipt printing alongside the A4 invoice
4. Mechanic commission tracking, if the workshop moves to that model

Each of those is a phase in its own right. None of them should be started on a hunch.
