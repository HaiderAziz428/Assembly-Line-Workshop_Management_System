# Phase 0 — Foundation

**Goal:** a deployed, authenticated, empty application connected to Postgres.
Nothing about workshops yet. When this phase ends you can log in, see an empty dashboard
shell, and every later phase becomes purely additive.

Read `README.md` first. The conventions there are binding.

---

## Scope

**In:** project scaffold, TypeScript strict, Tailwind + shadcn, Postgres, Drizzle, migrations,
auth with a single seeded user, app shell with navigation, money/phone/date helpers, deployment.

**Out:** customers, vehicles, jobs, invoices, any domain table. Do not create them yet.

---

## Steps

### 1. Scaffold

```bash
npx create-next-app@latest assembly-line --typescript --tailwind --eslint --app --src-dir=false
```

In `tsconfig.json` confirm `"strict": true`. Add `"noUncheckedIndexedAccess": true` — it
catches a whole class of bug in report code that indexes arrays by date.

### 2. Environment

Create `.env.local`, and `.env.example` committed to the repo with the same keys and empty
values.

```
DATABASE_URL=postgresql://...
AUTH_SECRET=            # openssl rand -base64 32
AUTH_URL=http://localhost:3000
APP_TIMEZONE=Asia/Karachi
```

Validate env at startup with Zod in `lib/env.ts` and import it everywhere instead of reading
`process.env` directly. A missing `DATABASE_URL` should fail loudly on boot, not with a
confusing error three screens into the app.

### 3. Database

Create a Neon (or Supabase) Postgres project. Enable the extensions Phase 1 needs:

```sql
create extension if not exists "pgcrypto";   -- gen_random_uuid()
create extension if not exists "pg_trgm";    -- fuzzy name search in Phase 1
```

### 4. Drizzle

```bash
npm i drizzle-orm postgres
npm i -D drizzle-kit
```

- `lib/db/schema.ts` — tables (only `users` this phase)
- `lib/db/index.ts` — exported `db` client
- `drizzle.config.ts` — points at the schema, outputs to `drizzle/`

Scripts in `package.json`:

```json
{
  "db:generate": "drizzle-kit generate",
  "db:migrate":  "drizzle-kit migrate",
  "db:studio":   "drizzle-kit studio",
  "db:seed":     "tsx scripts/seed.ts"
}
```

**Use generated migration files, not `db:push`.** Push is convenient in week one and a
liability the first time you need to know what changed.

### 5. `users` table

```ts
users
  id             uuid pk default gen_random_uuid()
  email          text not null unique
  password_hash  text not null
  name           text not null
  role           text not null default 'owner'   // 'owner' | 'advisor' | 'mechanic'
  deleted_at     timestamptz
  created_at     timestamptz not null default now()
  updated_at     timestamptz not null default now()
```

The workshop uses one shared login today. The `role` column exists now so that adding real
roles later is a feature, not a migration of every permission check in the codebase.
**Do not build role checking in this phase.**

### 6. Auth

Auth.js with the Credentials provider, bcrypt hashes, JWT session strategy.

- `middleware.ts` protects everything under `(app)/`, redirects to `/login`
- `lib/auth.ts` exports `auth()`, `signIn`, `signOut`
- `getCurrentUser()` helper that throws if unauthenticated — call it at the top of every
  Server Action from Phase 1 onward

Seed one user from env vars in `scripts/seed.ts`. Never commit a real password.

### 7. App shell

`app/(app)/layout.tsx` — sidebar on desktop, bottom tab bar under 768px. Counter staff will
use this on a phone; a desktop-only layout will not survive contact with the workshop.

Navigation slots, most linking nowhere yet:

```
Dashboard · Search · Jobs · Invoices · Customers · Stock · Reports · Settings
```

Header: workshop name, today's date in Asia/Karachi, sign out.

### 8. Helpers

Write these now, with unit tests. Every later phase depends on them.

- `lib/money.ts` — `toPaisa`, `fromPaisa`, `formatPKR`, `sumPaisa`
- `lib/phone.ts` — `normalisePhone`, `formatPhone`, `toWhatsAppNumber`
- `lib/dates.ts` — `nowInPK()`, `startOfDayPK(d)`, `endOfDayPK(d)`, `pkDayRange(from, to)`
- `lib/validation/common.ts` — shared Zod primitives: `phoneSchema`, `regSchema`, `moneySchema`

`moneySchema` accepts a user-typed string like `"1,250.50"` and outputs paisa as an integer.
Reject negatives except where a phase explicitly allows them.

### 9. Design tokens

Set brand colours in the Tailwind theme so nothing later hardcodes hex values:

```
navy   #0E213E     gold  #FCBD10
ink    #12233F     paper #F7F8FA
```

Use gold sparingly — reserve it for the single primary action on any given screen.

### 10. Deploy

Push to GitHub, connect to Vercel, set env vars, deploy. Confirm you can log in on the
deployed URL from a phone. Do not defer this to the end of the project; a deployment problem
found in Phase 6 is a bad week.

---

## Acceptance criteria

- [ ] `npm run build` passes, zero TS errors, `strict` on
- [ ] `npm run db:migrate` runs forward on an empty database
- [ ] `npm run db:seed` creates the single user
- [ ] Visiting `/dashboard` when signed out redirects to `/login`
- [ ] Signing in reaches the dashboard shell; sign out returns to login
- [ ] Nav renders as a sidebar at 1280px and a bottom bar at 390px
- [ ] `formatPKR(125050)` returns `Rs 1,251` (rounded display, exact storage)
- [ ] `normalisePhone("0322-418 8020")` returns `"923224188020"`
- [ ] `startOfDayPK()` at 02:00 UTC returns the correct Pakistani calendar day
- [ ] The app is live on Vercel and can be signed into from a phone

---

## Do not do in this phase

Do not create domain tables. Do not build role or permission checks. Do not add a REST API —
Server Actions only. Do not style individual screens beyond the shell; per-screen design
belongs to the phase that owns the screen.
