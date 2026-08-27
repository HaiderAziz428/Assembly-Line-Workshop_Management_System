import { sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { PK_TIMEZONE } from "@/lib/dates";
import type { ExpenseCategory } from "@/lib/db/schema";
import { ageingBucket, type AgeingRow, type RevenueBasis } from "./labels";
import {
  daysBetween,
  eachDay,
  percentChange,
  previousPeriod,
  type DayKey,
  type Period,
} from "@/lib/periods";

/**
 * The reporting engine.
 *
 * Plain parameterised SQL rather than the query builder: these are
 * aggregates, and they are clearer and faster written out.
 *
 * ── The one rule that matters ────────────────────────────────────────────
 * Every period boundary is a calendar day in Asia/Karachi, converted inside
 * the query with `at time zone`. A payment at 03:00 on 12 August is stored
 * as 22:00 UTC on the 11th; grouping by the UTC date puts it in the wrong
 * day and the owner's daily total will not match the cash drawer.
 *
 * ── The other rule ───────────────────────────────────────────────────────
 * Collected and Invoiced are different numbers and are never mixed.
 *   Invoiced  — value of invoices issued in the period, paid or not.
 *               How much work the workshop did.
 *   Collected — value of payments received in the period, whenever the
 *               invoice was issued. How much money came in.
 * They diverge by exactly as much udhaar as exists, which here is a lot.
 * Voided invoices are excluded from both, and so are payments against them.
 */

/** `(col at time zone 'Asia/Karachi')::date` */
const pkDate = (column: string) =>
  sql.raw(`(${column} at time zone '${PK_TIMEZONE}')::date`);

const num = (v: unknown) => Number(v ?? 0);

/* ── revenue ─────────────────────────────────────────────────────────── */

export type DayRow = {
  day: DayKey;
  collectedPaisa: number;
  invoicedPaisa: number;
  invoiceCount: number;
};

/** One row per Pakistani calendar day, including days with nothing on them. */
export async function getRevenueByDay(period: Period): Promise<DayRow[]> {
  const collected = await db.execute<{ day: string; total: string }>(sql`
    select ${pkDate("p.received_at")} as day,
           coalesce(sum(p.amount_paisa), 0)::bigint as total
    from payments p
    join invoices i on i.id = p.invoice_id
    where i.voided_at is null
      and ${pkDate("p.received_at")} between ${period.from}::date and ${period.to}::date
    group by 1
  `);

  const invoiced = await db.execute<{
    day: string;
    total: string;
    n: string;
  }>(sql`
    select ${pkDate("i.issued_at")} as day,
           coalesce(sum(i.total_paisa), 0)::bigint as total,
           count(*)::int as n
    from invoices i
    where i.voided_at is null
      and ${pkDate("i.issued_at")} between ${period.from}::date and ${period.to}::date
    group by 1
  `);

  const collectedBy = new Map(
    collected.map((r) => [String(r.day).slice(0, 10), num(r.total)]),
  );
  const invoicedBy = new Map(
    invoiced.map((r) => [
      String(r.day).slice(0, 10),
      { total: num(r.total), n: num(r.n) },
    ]),
  );

  // Every day in the range, so a chart shows the quiet ones too.
  return eachDay(period.from, period.to).map((day) => ({
    day,
    collectedPaisa: collectedBy.get(day) ?? 0,
    invoicedPaisa: invoicedBy.get(day)?.total ?? 0,
    invoiceCount: invoicedBy.get(day)?.n ?? 0,
  }));
}

export type RevenueSummary = {
  collectedPaisa: number;
  invoicedPaisa: number;
  invoiceCount: number;
  jobCount: number;
  averageJobPaisa: number;
  /** Everything still owed, as of now — not period-bound. */
  outstandingPaisa: number;
  previous: {
    label: string;
    collectedPaisa: number;
    invoicedPaisa: number;
    collectedChange: number | null;
    invoicedChange: number | null;
  };
};

async function totalsFor(period: Period) {
  const [row] = await db.execute<{
    collected: string;
    invoiced: string;
    invoice_count: string;
  }>(sql`
    select
      (select coalesce(sum(p.amount_paisa), 0)::bigint
         from payments p
         join invoices i on i.id = p.invoice_id
        where i.voided_at is null
          and ${pkDate("p.received_at")} between ${period.from}::date and ${period.to}::date
      ) as collected,
      (select coalesce(sum(i.total_paisa), 0)::bigint
         from invoices i
        where i.voided_at is null
          and ${pkDate("i.issued_at")} between ${period.from}::date and ${period.to}::date
      ) as invoiced,
      (select count(*)::int
         from invoices i
        where i.voided_at is null
          and ${pkDate("i.issued_at")} between ${period.from}::date and ${period.to}::date
      ) as invoice_count
  `);

  return {
    collectedPaisa: num(row?.collected),
    invoicedPaisa: num(row?.invoiced),
    invoiceCount: num(row?.invoice_count),
  };
}

export async function getRevenueSummary(period: Period): Promise<RevenueSummary> {
  const prev = previousPeriod(period);

  const [now, before, extra] = await Promise.all([
    totalsFor(period),
    totalsFor(prev),
    db.execute<{ jobs: string; outstanding: string }>(sql`
      select
        (select count(*)::int
           from job_cards j
          where j.deleted_at is null
            and ${pkDate("j.received_at")} between ${period.from}::date and ${period.to}::date
        ) as jobs,
        (select coalesce(sum(i.total_paisa - coalesce(paid.total, 0)), 0)::bigint
           from invoices i
           left join (
             select invoice_id, sum(amount_paisa) as total
               from payments group by invoice_id
           ) paid on paid.invoice_id = i.id
          where i.voided_at is null and i.status in ('unpaid', 'partial')
        ) as outstanding
    `),
  ]);

  return {
    ...now,
    jobCount: num(extra[0]?.jobs),
    averageJobPaisa:
      now.invoiceCount > 0
        ? Math.round(now.invoicedPaisa / now.invoiceCount)
        : 0,
    outstandingPaisa: num(extra[0]?.outstanding),
    previous: {
      label: prev.label,
      collectedPaisa: before.collectedPaisa,
      invoicedPaisa: before.invoicedPaisa,
      collectedChange: percentChange(now.collectedPaisa, before.collectedPaisa),
      invoicedChange: percentChange(now.invoicedPaisa, before.invoicedPaisa),
    },
  };
}

/* ── profit ──────────────────────────────────────────────────────────── */

export type ProfitSummary = {
  basis: RevenueBasis;
  revenuePaisa: number;
  partsCostPaisa: number;
  grossProfitPaisa: number;
  expensesPaisa: number;
  netProfitPaisa: number;
  expensesByCategory: { category: ExpenseCategory; totalPaisa: number }[];
  partsWithoutCost: number;
};

/**
 * Parts cost is attributed to the invoice's **issue** date even when the
 * revenue basis is Collected. Matching cost to the day the cash arrived is
 * an accounting project; being explicit about the approximation is the
 * honest answer for a workshop dashboard, and the screen says so.
 *
 * Parts cost comes from `job_items.cost_paisa` and is never an expense row —
 * recording it in both places would quietly halve the apparent profit.
 */
export async function getProfitSummary(
  period: Period,
  basis: RevenueBasis,
): Promise<ProfitSummary> {
  const totals = await totalsFor(period);

  const [costs] = await db.execute<{ parts_cost: string; missing: string }>(sql`
    select
      coalesce(sum(it.cost_paisa * it.qty), 0)::bigint as parts_cost,
      count(*) filter (where it.cost_paisa is null)::int as missing
    from job_items it
    join job_cards j on j.id = it.job_card_id
    join invoices i on i.job_card_id = j.id
    where it.kind = 'part'
      and i.voided_at is null
      and ${pkDate("i.issued_at")} between ${period.from}::date and ${period.to}::date
  `);

  const byCategory = await db.execute<{ category: string; total: string }>(sql`
    select category, coalesce(sum(amount_paisa), 0)::bigint as total
    from expenses
    where deleted_at is null
      and spent_on between ${period.from}::date and ${period.to}::date
    group by 1
    order by 2 desc
  `);

  const revenuePaisa =
    basis === "collected" ? totals.collectedPaisa : totals.invoicedPaisa;
  const partsCostPaisa = Math.round(num(costs?.parts_cost));
  const expensesPaisa = byCategory.reduce((s, r) => s + num(r.total), 0);
  const grossProfitPaisa = revenuePaisa - partsCostPaisa;

  return {
    basis,
    revenuePaisa,
    partsCostPaisa,
    grossProfitPaisa,
    expensesPaisa,
    netProfitPaisa: grossProfitPaisa - expensesPaisa,
    expensesByCategory: byCategory.map((r) => ({
      category: r.category as ExpenseCategory,
      totalPaisa: num(r.total),
    })),
    partsWithoutCost: num(costs?.missing),
  };
}

/* ── receivables ─────────────────────────────────────────────────────── */

/** Oldest first. This screen is the one that pays for the project. */
export async function getReceivablesAgeing(): Promise<AgeingRow[]> {
  const rows = await db.execute<{
    id: string;
    invoice_no: string;
    customer_id: string;
    customer_name: string;
    customer_phone: string;
    vehicle_reg: string;
    public_token: string;
    issued_at: Date;
    total_paisa: string;
    paid_paisa: string;
    days_outstanding: string;
  }>(sql`
    select
      i.id, i.invoice_no, i.customer_id, i.customer_name, i.customer_phone,
      i.vehicle_reg, i.public_token, i.issued_at,
      i.total_paisa,
      coalesce(paid.total, 0)::bigint as paid_paisa,
      (
        (now() at time zone ${PK_TIMEZONE})::date
        - ${pkDate("i.issued_at")}
      )::int as days_outstanding
    from invoices i
    left join (
      select invoice_id, sum(amount_paisa) as total from payments group by invoice_id
    ) paid on paid.invoice_id = i.id
    where i.voided_at is null
      and i.status in ('unpaid', 'partial')
    order by i.issued_at asc
  `);

  return rows.map((r) => {
    const totalPaisa = num(r.total_paisa);
    const paidPaisa = num(r.paid_paisa);
    const days = Math.max(0, num(r.days_outstanding));
    return {
      id: r.id,
      invoiceNo: r.invoice_no,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      vehicleReg: r.vehicle_reg,
      publicToken: r.public_token,
      issuedAt: r.issued_at,
      totalPaisa,
      paidPaisa,
      balancePaisa: Math.max(0, totalPaisa - paidPaisa),
      daysOutstanding: days,
      bucket: ageingBucket(days),
    };
  });
}

/* ── operations ──────────────────────────────────────────────────────── */

export type OperationsStats = {
  byStatus: { status: string; n: number }[];
  averageTurnaroundHours: number | null;
  topServices: { description: string; n: number }[];
  topCustomers: { id: string; name: string; totalPaisa: number }[];
  busiestWeekday: { weekday: string; n: number }[];
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export async function getOperationsStats(
  period: Period,
): Promise<OperationsStats> {
  const [byStatus, turnaround, services, customers, weekdays] =
    await Promise.all([
      db.execute<{ status: string; n: string }>(sql`
        select status, count(*)::int as n
        from job_cards
        where deleted_at is null
          and ${pkDate("received_at")} between ${period.from}::date and ${period.to}::date
        group by 1 order by 2 desc
      `),
      db.execute<{ hours: string | null }>(sql`
        select avg(extract(epoch from (delivered_at - received_at)) / 3600) as hours
        from job_cards
        where deleted_at is null and delivered_at is not null
          and ${pkDate("delivered_at")} between ${period.from}::date and ${period.to}::date
      `),
      db.execute<{ description: string; n: string }>(sql`
        select it.description, count(*)::int as n
        from job_items it
        join job_cards j on j.id = it.job_card_id
        where j.deleted_at is null
          and ${pkDate("j.received_at")} between ${period.from}::date and ${period.to}::date
        group by 1 order by 2 desc, 1 asc limit 10
      `),
      db.execute<{ id: string; name: string; total: string }>(sql`
        select i.customer_id as id, i.customer_name as name,
               coalesce(sum(i.total_paisa), 0)::bigint as total
        from invoices i
        where i.voided_at is null
          and ${pkDate("i.issued_at")} between ${period.from}::date and ${period.to}::date
        group by 1, 2 order by 3 desc limit 10
      `),
      db.execute<{ dow: string; n: string }>(sql`
        select extract(dow from ${pkDate("received_at")})::int as dow,
               count(*)::int as n
        from job_cards
        where deleted_at is null
          and ${pkDate("received_at")} between ${period.from}::date and ${period.to}::date
        group by 1 order by 2 desc
      `),
    ]);

  const hours = turnaround[0]?.hours;

  return {
    byStatus: byStatus.map((r) => ({ status: r.status, n: num(r.n) })),
    averageTurnaroundHours:
      hours === null || hours === undefined
        ? null
        : Math.round(Number(hours) * 10) / 10,
    topServices: services.map((r) => ({
      description: r.description,
      n: num(r.n),
    })),
    topCustomers: customers.map((r) => ({
      id: r.id,
      name: r.name,
      totalPaisa: num(r.total),
    })),
    busiestWeekday: weekdays.map((r) => ({
      weekday: WEEKDAYS[num(r.dow)] ?? "—",
      n: num(r.n),
    })),
  };
}

/* ── dashboard ───────────────────────────────────────────────────────── */

export type DashboardData = {
  today: DayKey;
  collectedTodayPaisa: number;
  collectedWeekPaisa: number;
  weekChange: number | null;
  inShop: number;
  readyForPickup: number;
  overdue: number;
  outstandingPaisa: number;
  outstandingCount: number;
  lowStockCount: number;
};

export async function getDashboardData(
  today: DayKey,
  weekFrom: DayKey,
  weekTo: DayKey,
  lastWeekFrom: DayKey,
  lastWeekTo: DayKey,
): Promise<DashboardData> {
  const [row] = await db.execute<Record<string, string>>(sql`
    select
      (select coalesce(sum(p.amount_paisa), 0)::bigint
         from payments p join invoices i on i.id = p.invoice_id
        where i.voided_at is null and ${pkDate("p.received_at")} = ${today}::date
      ) as today_collected,
      (select coalesce(sum(p.amount_paisa), 0)::bigint
         from payments p join invoices i on i.id = p.invoice_id
        where i.voided_at is null
          and ${pkDate("p.received_at")} between ${weekFrom}::date and ${weekTo}::date
      ) as week_collected,
      (select coalesce(sum(p.amount_paisa), 0)::bigint
         from payments p join invoices i on i.id = p.invoice_id
        where i.voided_at is null
          and ${pkDate("p.received_at")} between ${lastWeekFrom}::date and ${lastWeekTo}::date
      ) as last_week_collected,
      (select count(*)::int from job_cards
        where deleted_at is null
          and status in ('received', 'in_progress', 'awaiting_parts', 'ready')
      ) as in_shop,
      (select count(*)::int from job_cards
        where deleted_at is null and status = 'ready'
      ) as ready,
      (select count(*)::int from job_cards
        where deleted_at is null
          and status in ('received', 'in_progress', 'awaiting_parts')
          and promised_at is not null and promised_at < now()
      ) as overdue,
      (select coalesce(sum(i.total_paisa - coalesce(paid.total, 0)), 0)::bigint
         from invoices i
         left join (
           select invoice_id, sum(amount_paisa) as total from payments group by invoice_id
         ) paid on paid.invoice_id = i.id
        where i.voided_at is null and i.status in ('unpaid', 'partial')
      ) as outstanding,
      (select count(*)::int from invoices
        where voided_at is null and status in ('unpaid', 'partial')
      ) as outstanding_count,
      (select count(*)::int from stock_items
        where deleted_at is null and qty_on_hand <= reorder_level
      ) as low_stock
  `);

  const week = num(row?.week_collected);
  const lastWeek = num(row?.last_week_collected);

  return {
    today,
    collectedTodayPaisa: num(row?.today_collected),
    collectedWeekPaisa: week,
    weekChange: percentChange(week, lastWeek),
    inShop: num(row?.in_shop),
    readyForPickup: num(row?.ready),
    overdue: num(row?.overdue),
    outstandingPaisa: num(row?.outstanding),
    outstandingCount: num(row?.outstanding_count),
    lowStockCount: num(row?.low_stock),
  };
}

export { daysBetween };
