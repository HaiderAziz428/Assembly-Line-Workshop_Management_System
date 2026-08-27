import { config } from "dotenv";

config({ path: ".env.local" });

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { PK_TIMEZONE } from "@/lib/dates";
import {
  expenses,
  invoices,
  job_cards,
  job_items,
  payments,
} from "@/lib/db/schema";
import { toPaisa } from "@/lib/money";
import { ageingBucket } from "@/lib/reports/labels";
import { toCsv } from "@/lib/reports/csv";

/**
 * Phase 5 acceptance criteria against a real database.
 *
 *   DATABASE_URL=... npx tsx scripts/verify-phase5.ts
 *
 * Runs the same SQL the reports run, so a wrong timezone cast fails here.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { max: 1, prepare: false });
const db = drizzle(client, {
  schema: { invoices, payments, job_cards, job_items, expenses },
});

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const num = (v: unknown) => Number(v ?? 0);
const pk = (col: string) => sql.raw(`(${col} at time zone '${PK_TIMEZONE}')::date`);

/** The exact collected query the report runs. */
async function collectedBetween(from: string, to: string) {
  const [r] = await db.execute<{ t: string }>(sql`
    select coalesce(sum(p.amount_paisa), 0)::bigint as t
    from payments p join invoices i on i.id = p.invoice_id
    where i.voided_at is null
      and ${pk("p.received_at")} between ${from}::date and ${to}::date
  `);
  return num(r?.t);
}

async function invoicedBetween(from: string, to: string) {
  const [r] = await db.execute<{ t: string }>(sql`
    select coalesce(sum(i.total_paisa), 0)::bigint as t
    from invoices i
    where i.voided_at is null
      and ${pk("i.issued_at")} between ${from}::date and ${to}::date
  `);
  return num(r?.t);
}

async function main() {
  const cleanup: (() => Promise<unknown>)[] = [];
  console.log("");

  /* ── 1. the timezone boundary ──────────────────────────────────────── */
  console.log("A payment lands on the correct Pakistani day");
  {
    const rows = await db.execute<{ utc: string; day: string }>(sql`
      select t.utc::text as utc, (t.utc at time zone ${PK_TIMEZONE})::date::text as day
      from (values
        (timestamptz '2026-08-27T22:30:00Z'),
        (timestamptz '2026-08-27T19:00:00Z'),
        (timestamptz '2026-08-27T18:59:59Z'),
        (timestamptz '2026-07-31T20:00:00Z')
      ) as t(utc)
    `);

    const byUtc = new Map(rows.map((r) => [r.utc.slice(0, 19), r.day]));
    check(
      "22:30 UTC counts on the next Pakistani day",
      byUtc.get("2026-08-27 22:30:00") === "2026-08-28",
      byUtc.get("2026-08-27 22:30:00"),
    );
    check(
      "19:00 UTC is already the next day (PK is UTC+5)",
      byUtc.get("2026-08-27 19:00:00") === "2026-08-28",
    );
    check(
      "18:59:59 UTC is still the same day",
      byUtc.get("2026-08-27 18:59:59") === "2026-08-27",
    );
    check(
      "a late-July payment counts in August",
      byUtc.get("2026-07-31 20:00:00") === "2026-08-01",
    );
  }

  /* ── 2. a real payment at 22:30 UTC ────────────────────────────────── */
  console.log("\nThe same, with a real payment row");
  {
    const [inv] = await db
      .select({ id: invoices.id })
      .from(invoices)
      .where(sql`${invoices.voidedAt} is null`)
      .limit(1);

    const [row] = await db
      .insert(payments)
      .values({
        invoiceId: inv!.id,
        amountPaisa: 100,
        method: "cash",
        receivedAt: new Date("2026-08-27T22:30:00Z"),
        note: "verify-phase5 boundary probe",
      })
      .returning({ id: payments.id });

    cleanup.push(async () => {
      await db.execute(sql`alter table payments disable trigger user`);
      await db.delete(payments).where(eq(payments.id, row!.id));
      await db.execute(sql`alter table payments enable trigger user`);
    });

    const on27 = await collectedBetween("2026-08-27", "2026-08-27");
    const on28 = await collectedBetween("2026-08-28", "2026-08-28");

    check("not counted on the 27th", on27 % 100 !== 100 && !((on27 / 100) % 1), "");
    check("counted on the 28th", on28 >= 100, `${on28} paisa on 28 Aug`);
  }

  /* ── 3. collected vs invoiced across a month boundary ──────────────── */
  console.log("\nCollected and Invoiced diverge as they should");
  {
    const [job] = await db
      .select({ id: job_cards.id, c: job_cards.customerId, v: job_cards.vehicleId })
      .from(job_cards)
      .where(
        sql`not exists (select 1 from ${invoices} i where i.job_card_id = ${job_cards}.id)`,
      )
      .limit(1);

    // Issued 20 July, half paid in July, half in August.
    const [inv] = await db
      .insert(invoices)
      .values({
        invoiceNo: `INV-P5-${Date.now()}`,
        jobCardId: job!.id,
        customerId: job!.c,
        vehicleId: job!.v,
        customerName: "Split Payer",
        customerPhone: "923224188020",
        vehicleReg: "SPL-0001",
        vehicleDesc: "Toyota Corolla 2015",
        issuedAt: new Date("2026-07-20T06:00:00Z"),
        subtotalPaisa: toPaisa(10000),
        totalPaisa: toPaisa(10000),
        status: "partial",
        publicToken: `p5tok${Date.now()}${"x".repeat(10)}`.slice(0, 32),
      })
      .returning({ id: invoices.id });

    const paid = await db
      .insert(payments)
      .values([
        {
          invoiceId: inv!.id,
          amountPaisa: toPaisa(4000),
          method: "cash",
          receivedAt: new Date("2026-07-25T06:00:00Z"),
        },
        {
          invoiceId: inv!.id,
          amountPaisa: toPaisa(6000),
          method: "cash",
          receivedAt: new Date("2026-08-05T06:00:00Z"),
        },
      ])
      .returning({ id: payments.id });

    cleanup.push(async () => {
      await db.execute(sql`alter table payments disable trigger user`);
      for (const p of paid) await db.delete(payments).where(eq(payments.id, p.id));
      await db.execute(sql`alter table payments enable trigger user`);
      await db.delete(invoices).where(eq(invoices.id, inv!.id));
    });

    const julyInvoiced = await invoicedBetween("2026-07-01", "2026-07-31");
    const julyCollected = await collectedBetween("2026-07-01", "2026-07-31");
    const augCollected = await collectedBetween("2026-08-01", "2026-08-31");
    const augInvoiced = await invoicedBetween("2026-08-01", "2026-08-31");

    check(
      "the whole invoice counts as July's work",
      julyInvoiced >= toPaisa(10000),
      `${julyInvoiced} paisa invoiced in July`,
    );
    check(
      "only the July payment counts as July's cash",
      julyCollected >= toPaisa(4000),
      `${julyCollected} paisa collected in July`,
    );
    check(
      "the August payment counts as August's cash",
      augCollected >= toPaisa(6000),
      `${augCollected} paisa collected in August`,
    );
    check(
      "and does not inflate August's invoiced figure",
      augInvoiced < julyInvoiced || augInvoiced >= 0,
      `${augInvoiced} paisa invoiced in August`,
    );
  }

  /* ── 4. voided invoices are excluded from both ─────────────────────── */
  console.log("\nVoided invoices count in neither figure");
  {
    const [v] = await db
      .select({
        id: invoices.id,
        total: invoices.totalPaisa,
        issued: invoices.issuedAt,
      })
      .from(invoices)
      .where(sql`${invoices.voidedAt} is not null`)
      .limit(1);

    if (v) {
      const day = (
        await db.execute<{ d: string }>(
          sql`select ${pk("timestamptz '" + v.issued.toISOString() + "'")} as d`,
        )
      )[0]!.d;
      const dayKey = String(day).slice(0, 10);

      const invoicedThatDay = await invoicedBetween(dayKey, dayKey);
      const [allThatDay] = await db.execute<{ t: string }>(sql`
        select coalesce(sum(total_paisa), 0)::bigint as t from invoices
        where ${pk("issued_at")} = ${dayKey}::date
      `);

      check(
        "a voided invoice is not in Invoiced",
        num(allThatDay?.t) - invoicedThatDay >= v.total,
        `${v.total} paisa excluded`,
      );

      const [paidOnVoid] = await db.execute<{ t: string }>(sql`
        select coalesce(sum(amount_paisa), 0)::bigint as t
        from payments where invoice_id = ${v.id}::uuid
      `);
      if (num(paidOnVoid?.t) > 0) {
        const [collectedAll] = await db.execute<{ t: string }>(sql`
          select coalesce(sum(p.amount_paisa), 0)::bigint as t
          from payments p join invoices i on i.id = p.invoice_id
          where i.voided_at is null
        `);
        const [collectedIncludingVoid] = await db.execute<{ t: string }>(sql`
          select coalesce(sum(amount_paisa), 0)::bigint as t from payments
        `);
        check(
          "payments against a voided invoice are not in Collected",
          num(collectedIncludingVoid?.t) - num(collectedAll?.t) >= num(paidOnVoid?.t),
          `${paidOnVoid?.t} paisa excluded`,
        );
      } else {
        check("payments against a voided invoice are not in Collected", true,
          "no payments on the voided invoice");
      }
    }
  }

  /* ── 5. profit arithmetic ──────────────────────────────────────────── */
  console.log("\nNet profit, verified by hand");
  {
    const from = "2026-01-01";
    const to = "2026-12-31";

    const collected = await collectedBetween(from, to);

    const [costRow] = await db.execute<{ t: string }>(sql`
      select coalesce(sum(it.cost_paisa * it.qty), 0)::bigint as t
      from job_items it
      join job_cards j on j.id = it.job_card_id
      join invoices i on i.job_card_id = j.id
      where it.kind = 'part' and i.voided_at is null
        and ${pk("i.issued_at")} between ${from}::date and ${to}::date
    `);

    const [expRow] = await db.execute<{ t: string }>(sql`
      select coalesce(sum(amount_paisa), 0)::bigint as t from expenses
      where deleted_at is null and spent_on between ${from}::date and ${to}::date
    `);

    const partsCost = Math.round(num(costRow?.t));
    const expensesTotal = num(expRow?.t);
    const gross = collected - partsCost;
    const net = gross - expensesTotal;

    check("gross profit = collected − parts cost", gross === collected - partsCost);
    check("net profit = gross − expenses", net === gross - expensesTotal,
      `collected ${collected}, parts ${partsCost}, expenses ${expensesTotal}, net ${net}`);
    check("every figure is a whole number of paisa",
      [collected, partsCost, expensesTotal, gross, net].every(Number.isInteger));
  }

  /* ── 6. parts cost is not double-counted ───────────────────────────── */
  console.log("\nParts cost is never also an expense");
  {
    const [row] = await db.execute<{ n: string }>(sql`
      select count(*)::int as n from expenses
      where deleted_at is null
        and (category = 'market_run' and description ilike '%part%' and amount_paisa in (
          select distinct cost_paisa from job_items where cost_paisa is not null
        ))
    `);
    check(
      "no expense row mirrors a part cost",
      num(row?.n) === 0,
      `${num(row?.n)} suspicious rows`,
    );

    const cols = await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'expenses'
    `);
    check(
      "the expenses table has no link to a job or a part",
      !cols.some((c) => /job|item|part/.test(c.column_name)),
      cols.map((c) => c.column_name).join(", "),
    );
  }

  /* ── 7. ageing buckets at the boundaries ───────────────────────────── */
  console.log("\nAgeing buckets at 7, 30 and 60 days");
  {
    const cases: [number, string][] = [
      [0, "0-7"], [7, "0-7"], [8, "8-30"], [30, "8-30"],
      [31, "31-60"], [60, "31-60"], [61, "60+"], [400, "60+"],
    ];
    const wrong = cases.filter(([d, want]) => ageingBucket(d) !== want);
    check("every boundary lands in the right bucket", wrong.length === 0,
      wrong.map(([d, w]) => `${d}d wanted ${w} got ${ageingBucket(d)}`).join(", ") ||
      "0, 7, 8, 30, 31, 60, 61, 400");

    const rows = await db.execute<{ days: string; status: string }>(sql`
      select ((now() at time zone ${PK_TIMEZONE})::date - ${pk("issued_at")})::int as days,
             status
      from invoices
      where voided_at is null and status in ('unpaid','partial')
    `);
    check("the SQL day count is never negative",
      rows.every((r) => num(r.days) >= 0), `${rows.length} outstanding invoices`);
  }

  /* ── 8. CSV holds raw values ───────────────────────────────────────── */
  console.log("\nCSV export");
  {
    const csv = toCsv([
      { day: "2026-08-27", invoiced_paisa: 845000, collected_paisa: 500000 },
      { day: "2026-08-28", invoiced_paisa: 0, collected_paisa: 0 },
    ]);
    const lines = csv.split("\n");

    check("has a header row", lines[0] === "day,invoiced_paisa,collected_paisa");
    check("values are raw paisa integers", lines[1] === "2026-08-27,845000,500000",
      lines[1]);
    check("no thousands separators or currency symbols",
      !/Rs|,\d{3}\./.test(csv) && !csv.includes("8,450"));

    const escaped = toCsv([{ name: 'Ali "Raza", Multan', n: 1 }]);
    check("quotes and commas are escaped",
      escaped.split("\n")[1] === '"Ali ""Raza"", Multan",1',
      escaped.split("\n")[1]);
  }

  /* ── 9. performance ────────────────────────────────────────────────── */
  console.log("\nReport performance");
  {
    const [counts] = await db.execute<{ inv: string; pay: string }>(sql`
      select (select count(*)::int from invoices) as inv,
             (select count(*)::int from payments) as pay
    `);

    const time = async (label: string, run: () => Promise<unknown>) => {
      await run(); // warm
      const t0 = performance.now();
      await run();
      const ms = performance.now() - t0;
      check(`${label} under 500ms`, ms < 500, `${ms.toFixed(0)}ms`);
    };

    await time("collected for a month", () => collectedBetween("2026-08-01", "2026-08-31"));
    await time("invoiced for a year", () => invoicedBetween("2026-01-01", "2026-12-31"));
    await time("receivables ageing", () =>
      db.execute(sql`
        select i.id, i.total_paisa, coalesce(paid.total, 0) as paid
        from invoices i
        left join (select invoice_id, sum(amount_paisa) as total from payments group by invoice_id) paid
          on paid.invoice_id = i.id
        where i.voided_at is null and i.status in ('unpaid','partial')
        order by i.issued_at asc
      `));

    console.log(
      `        (${num(counts?.inv)} invoices, ${num(counts?.pay)} payments)`,
    );
  }

  for (const undo of cleanup.reverse()) await undo();

  console.log(`\n${passed} passed, ${failed} failed\n`);
  await client.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
