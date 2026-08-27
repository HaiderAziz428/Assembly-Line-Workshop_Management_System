# Phase 1 — Customers, Vehicles & Universal Search

**Goal:** every car and every owner is in the system, and one search box finds any of them by
phone, plate, name or chassis number.

This phase delivers the feature the whole project exists for. Take the search seriously.

**Prerequisite:** Phase 0 acceptance criteria all met.

---

## Scope

**In:** customer records, vehicle records, the link between them, ownership change history,
universal search, customer and vehicle detail pages.

**Out:** job cards, invoices, money of any kind. The vehicle page will have an empty
"Service history" section — that is correct, Phase 2 fills it.

---

## Data model

```ts
customers
  id                uuid pk
  name              text not null
  phone             text not null              // as typed, for display
  phone_normalised  text not null unique       // see README convention 3
  alt_phone         text
  alt_phone_normalised text
  address           text
  notes             text
  deleted_at        timestamptz
  created_at, updated_at

vehicles
  id                    uuid pk
  registration          text not null          // as typed
  registration_normalised text not null unique
  customer_id           uuid not null references customers(id)   // CURRENT owner
  make                  text not null          // Toyota, Honda, Suzuki
  model                 text not null          // Corolla, Civic, Mehran
  year                  integer
  colour                text
  chassis_no            text
  engine_no             text
  fuel_type             text                   // petrol | diesel | cng | hybrid
  notes                 text
  deleted_at            timestamptz
  created_at, updated_at

vehicle_owner_history
  id           uuid pk
  vehicle_id   uuid not null references vehicles(id)
  customer_id  uuid not null references customers(id)
  from_date    date not null
  to_date      date                            // null = current
  created_at
```

### Why ownership is modelled this way

`vehicles.customer_id` is the current owner, so the common query is a single join with no
date logic. `vehicle_owner_history` is an append-only record so that a job card from 2024
still shows who owned the car *then*.

Used cars change hands regularly in Pakistan. When the owner changes: close the open history
row (`to_date = today`), insert a new open row, update `vehicles.customer_id` — all three in
one transaction.

**Past job cards are never reassigned to the new owner.** They belong to the person who paid.

### Indexes

```sql
create unique index on customers (phone_normalised) where deleted_at is null;
create unique index on vehicles  (registration_normalised) where deleted_at is null;
create index on vehicles (customer_id);
create index customers_name_trgm  on customers using gin (name gin_trgm_ops);
create index vehicles_chassis_trgm on vehicles using gin (chassis_no gin_trgm_ops);
```

Partial unique indexes matter: a soft-deleted customer must not block re-registering that
phone number.

---

## Universal search

One input at `/search`, also mounted in the header on every page. Accepts anything.

### Resolution order

1. **Looks like a phone number** (7+ digits after stripping non-digits) → normalise, exact
   match on `customers.phone_normalised` and `alt_phone_normalised`
2. **Looks like a registration** (letters and digits mixed, under 12 chars) → normalise,
   exact match, then prefix match
3. **Otherwise** → trigram similarity on `customers.name`, plus prefix match on
   `vehicles.chassis_no`

Run all applicable branches and merge, ranked: exact phone, exact registration, prefix
registration, name similarity. Never make the user choose a search type first — they are
holding a set of keys and a customer is waiting.

### Behaviour

- Debounce 250ms, search as they type, minimum 2 characters
- Results grouped: **Vehicles** then **Customers**
- A vehicle result shows plate, make/model, owner name, owner phone
- Exactly one result → keyboard Enter jumps straight to it
- Empty state offers **Add customer** and **Add vehicle** prefilled with what was typed —
  the most common search that finds nothing is a new customer standing at the counter
- Target under 150ms on 5,000 vehicles. Test with seeded volume, not ten rows.

---

## Screens

### `/customers` — list
Search, sort by recently active, paginated. Columns: name, phone, vehicle count.

### `/customers/new` and `/customers/[id]/edit`
Name and phone required, everything else optional.

**Duplicate detection is required.** On blur of the phone field, check
`phone_normalised`. If it matches an existing customer, show inline: *"Ali Raza already has
this number — open that record instead?"* Do not silently create a second customer. Duplicate
customers are how vehicle history quietly fragments.

### `/customers/[id]` — detail
Contact details, their vehicles as cards, an empty "Recent jobs" section for Phase 2, and a
**Message on WhatsApp** button using `toWhatsAppNumber()`.

### `/vehicles/new` and `/vehicles/[id]/edit`
Registration, make, model and owner required. Owner field is a searchable customer picker
with **Create new customer** inline — do not force the user to leave the page and lose their
work.

Make and model as free text with autocomplete from existing values. Do not build a fixed
dropdown of car models; it will be wrong and it will be a maintenance burden.

### `/vehicles/[id]` — detail
The most important page in the application. Structure it now even though most sections are
empty until later phases:

```
Plate · Make Model Year · Colour
Current owner (linked) · phone · WhatsApp button
Chassis / engine / fuel
── Service history ────────────  (Phase 2)
── Reminders ─────────────────   (Phase 6)
── Ownership history ─────────   (this phase, collapsed by default)
[ Open new job card ]            (Phase 2)
```

### `/vehicles/[id]/transfer`
Change owner. Pick or create the new customer, confirm, run the three-step transaction.
Show a clear warning that past jobs stay with the previous owner.

---

## Server Actions

`lib/actions/customers.ts` · `lib/actions/vehicles.ts`

```
createCustomer, updateCustomer, softDeleteCustomer
createVehicle,  updateVehicle,  softDeleteVehicle, transferVehicleOwner
search(query: string)
```

Every one: `getCurrentUser()` first, Zod-validate second, then act. `revalidatePath` the
affected routes. Return typed results — never throw raw database errors at the UI.

---

## Seed data

Extend `scripts/seed.ts`: 40 customers, 60 vehicles, realistic Pakistani names and Multan
plates (`MNA-1234`, `MLD-5678`), a spread of Toyota / Honda / Suzuki models, two vehicles with
an ownership transfer already recorded.

Add a `--volume` flag generating 5,000 vehicles so search performance is tested honestly.

---

## Acceptance criteria

- [ ] Searching `03224188020`, `+92 322 4188020` and `0322-418 8020` all return the same customer
- [ ] Searching `mna1234`, `MNA-1234` and `mna 1234` all return the same vehicle
- [ ] Partial name search returns sensible ranked results
- [ ] Search returns in under 150ms with 5,000 vehicles seeded
- [ ] Creating a customer with an existing phone number is blocked with a link to that record
- [ ] A vehicle cannot be created without an owner
- [ ] Transferring ownership updates the current owner and appends to history in one transaction
- [ ] Soft-deleting a customer removes them from lists but retains their vehicles in the database
- [ ] A soft-deleted customer's phone number can be used for a new customer
- [ ] Every screen usable at 390px wide
- [ ] Search input reachable from every page in the app shell

---

## Do not do in this phase

No job cards, no invoices, no prices, no PDF. Do not build a fixed list of car makes and
models. Do not add a "customer type" or "membership tier" concept. Do not build bulk import —
the workshop's history will be entered as cars arrive.
