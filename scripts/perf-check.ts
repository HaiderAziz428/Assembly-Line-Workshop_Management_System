import { config } from "dotenv";

config({ path: ".env.local" });

/**
 * The performance pass.
 *
 * Runs the ten queries the workshop actually waits on, against whatever
 * volume the database currently holds, and fails if any of them misses its
 * target. Targets are from the Phase 6 brief:
 *
 *   search     under 150ms
 *   dashboard  under 300ms
 *   reports    under 500ms
 *
 * Each query is run once to warm the cache and then timed, because the
 * first run of anything on a cold buffer pool measures the disk rather
 * than the plan. EXPLAIN output is printed with --explain when a query
 * misses, so the reason is visible rather than guessed at.
 *
 *   npm run perf
 *   npm run perf -- --explain
 */

const EXPLAIN = process.argv.includes("--explain");

type Check = {
  name: string;
  budgetMs: number;
  sql: string;
};

const PK = "Asia/Karachi";

const CHECKS: Check[] = [
  {
    name: "search by phone",
    budgetMs: 150,
    sql: `select id, name, phone from customers
          where deleted_at is null and phone_normalised like '%4188020%'
          limit 20`,
  },
  {
    name: "search by registration",
    budgetMs: 150,
    sql: `select id, registration, make, model from vehicles
          where deleted_at is null and registration_normalised like 'MNA%'
          limit 20`,
  },
  {
    name: "search by name (trigram)",
    budgetMs: 150,
    sql: `select id, name from customers
          where deleted_at is null and name ilike '%raza%'
          order by similarity(name, 'raza') desc
          limit 20`,
  },
  {
    name: "job board (active cards)",
    budgetMs: 300,
    sql: `select j.id, j.job_no, j.status, v.registration, c.name
          from job_cards j
          join vehicles v on v.id = j.vehicle_id
          join customers c on c.id = j.customer_id
          where j.deleted_at is null
            and j.status in ('received','diagnosed','awaiting_parts','in_progress','ready')
          order by j.received_at desc`,
  },
  {
    name: "dashboard — collected this week",
    budgetMs: 300,
    sql: `select coalesce(sum(p.amount_paisa), 0)::bigint
          from payments p join invoices i on i.id = p.invoice_id
          where i.voided_at is null
            and (p.received_at at time zone '${PK}')::date
                between (now() at time zone '${PK}')::date - 7
                    and (now() at time zone '${PK}')::date`,
  },
  {
    name: "dashboard — outstanding",
    budgetMs: 300,
    sql: `select count(*)::int,
                 coalesce(sum(i.total_paisa), 0)::bigint
          from invoices i
          where i.status in ('unpaid','partial') and i.voided_at is null`,
  },
  {
    name: "invoice list",
    budgetMs: 300,
    sql: `select i.id, i.invoice_no, i.status, i.total_paisa
          from invoices i
          order by case when i.status in ('unpaid','partial') then 0 else 1 end,
                   i.issued_at desc
          limit 300`,
  },
  {
    name: "revenue by day, one year",
    budgetMs: 500,
    sql: `select (p.received_at at time zone '${PK}')::date as day,
                 sum(p.amount_paisa)::bigint
          from payments p join invoices i on i.id = p.invoice_id
          where i.voided_at is null
            and (p.received_at at time zone '${PK}')::date
                >= (now() at time zone '${PK}')::date - 365
          group by 1 order by 1`,
  },
  {
    name: "receivables ageing",
    budgetMs: 500,
    sql: `select i.id, i.invoice_no, i.total_paisa,
                 coalesce((select sum(pp.amount_paisa) from payments pp
                           where pp.invoice_id = i.id), 0)::bigint as paid,
                 (now() at time zone '${PK}')::date
                   - (i.issued_at at time zone '${PK}')::date as days
          from invoices i
          where i.status in ('unpaid','partial') and i.voided_at is null
          order by i.issued_at asc
          limit 500`,
  },
  {
    name: "open reminders with latest odometer",
    budgetMs: 300,
    sql: `select r.id, r.label, r.due_date, r.due_odometer,
                 (select max(j.odometer_km) from job_cards j
                  where j.vehicle_id = v.id and j.deleted_at is null) as latest_km
          from reminders r
          join vehicles v on v.id = r.vehicle_id
          join customers c on c.id = r.customer_id
          where r.completed_at is null
            and r.dismissed_at is null
            and r.deleted_at is null
          order by r.due_date asc nulls last
          limit 500`,
  },
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const postgres = (await import("postgres")).default;
  const sql = postgres(databaseUrl, { prepare: false, max: 1 });

  const counts = await sql`
    select (select count(*) from customers) as customers,
           (select count(*) from vehicles)  as vehicles,
           (select count(*) from job_cards) as jobs,
           (select count(*) from invoices)  as invoices,
           (select count(*) from payments)  as payments,
           (select count(*) from reminders) as reminders
  `;
  const c = counts[0]!;
  console.log(
    `Against ${c.customers} customers, ${c.vehicles} vehicles, ${c.jobs} job cards, ` +
      `${c.invoices} invoices, ${c.payments} payments, ${c.reminders} reminders.\n`,
  );

  let failed = 0;

  for (const check of CHECKS) {
    // Warm first: a cold buffer pool measures the disk, not the plan.
    await sql.unsafe(check.sql);

    const runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const started = performance.now();
      await sql.unsafe(check.sql);
      runs.push(performance.now() - started);
    }
    const best = Math.min(...runs);
    const ok = best <= check.budgetMs;
    if (!ok) failed += 1;

    console.log(
      `  ${ok ? "PASS" : "FAIL"}  ${check.name.padEnd(36)} ` +
        `${best.toFixed(1).padStart(7)}ms  (budget ${check.budgetMs}ms)`,
    );

    if (EXPLAIN || !ok) {
      const plan = await sql.unsafe(`explain (analyze, buffers) ${check.sql}`);
      for (const row of plan) {
        console.log(`        ${Object.values(row)[0]}`);
      }
      console.log("");
    }
  }

  await sql.end();

  console.log(
    `\n${CHECKS.length - failed} of ${CHECKS.length} within budget.`,
  );
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
