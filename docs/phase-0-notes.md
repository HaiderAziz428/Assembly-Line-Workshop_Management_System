# Phase 0 — implementation notes

What was built, what differs from the brief, and what is left for you.

## Versions installed

Versions were resolved from the registry at build time, not from memory.

| Package | Version |
|---|---|
| next | 16.3.3 |
| react | 19.2.8 |
| next-auth (Auth.js v5) | 5.0.0-beta.32 |
| drizzle-orm / drizzle-kit | 0.45.2 / 0.31.10 |
| tailwindcss | 4.x (CSS-first config, no `tailwind.config.ts`) |
| zod | 4.4.3 |
| postgres (postgres-js) | 3.4.9 |

## Deviations from the brief

Three, all forced by current versions of the tools:

1. **`middleware.ts` is now `proxy.ts`.** Next 16 renamed the convention and
   emits a deprecation warning for the old name. Same file, same job.

2. **Tailwind 4 has no `tailwind.config.ts`.** Brand colours live as CSS custom
   properties in `app/globals.css` under `@theme inline`, which is where
   Tailwind 4 reads theme tokens from. `bg-navy`, `text-gold`, `bg-paper` and
   `text-ink` work as utilities; the shadcn semantic tokens (`--primary`,
   `--sidebar`, …) are mapped onto the brand palette so components inherit it
   without being restyled one by one.

3. **`vitest.config.mts`, not `.ts`.** Node 20 cannot `require()` an ES module,
   which is what loading a `.ts` vitest config triggers.

## Design token mapping

```
--primary        gold    the single primary action on a screen
--secondary      navy
--sidebar        navy    sidebar and mobile tab bar
--background     paper
--foreground     ink
--ring           gold    focus rings
```

Gold is deliberately scarce: it is the sign-in button, the active tab in the
bottom bar, and the focus ring. Nothing else.

## Verified by hand

- `npm run build` — clean, zero TS errors, `strict` + `noUncheckedIndexedAccess`
- `npm run lint` — clean
- `npm test` — 33 tests pass
- `npm run db:migrate` — ran forward on a brand-new empty database
- `npm run db:seed` — created the single user; re-running updates rather than duplicating
- Signed out, `/dashboard` → `/login?next=%2Fdashboard`
- Wrong password → error, stays on `/login`, email is preserved
- Correct password → `/dashboard`; sign out → `/login`
- Signed in, `/login` → `/dashboard`
- Sidebar at 1280px, bottom tab bar at 390px, no horizontal scroll at either

## Left for you — needs your accounts

Steps 3 and 10 of the brief need credentials this machine does not have.

**1. Create the Postgres project** (Neon or Supabase), then:

```bash
# .env.local
DATABASE_URL=<connection string from the dashboard>
AUTH_SECRET=$(openssl rand -base64 32)

npm run db:migrate    # creates the extensions and the users table
npm run db:seed       # creates the single login
```

The extensions (`pgcrypto`, `pg_trgm`) are created by migration `0000`, so you
do not need to run that SQL by hand.

**2. Deploy.**

```bash
git remote add origin git@github.com:<you>/assembly-line.git
git push -u origin main
```

Then import the repo on Vercel and set `DATABASE_URL`, `AUTH_SECRET`,
`AUTH_URL` (the deployed URL) and `APP_TIMEZONE=Asia/Karachi`. `SEED_USER_*`
are only needed if you run the seed against production.

Sign in from a phone on the deployed URL before starting Phase 1.

## Known advisory

`npm audit` reports a moderate esbuild advisory reaching a dev-only transitive
dependency of `drizzle-kit`. `npm audit fix --force` would downgrade
`drizzle-kit` to 0.18, which is a breaking change and worse. It does not ship
in the build. Left as is.
