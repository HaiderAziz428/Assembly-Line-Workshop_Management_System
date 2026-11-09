import { getCurrentUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import {
  fetchOperationsStats,
  fetchProfitSummary,
  fetchReceivablesAgeing,
  fetchRevenueByDay,
} from "@/lib/actions/reports";
import { resolvePeriod, type PeriodKey } from "@/lib/periods";
import { type RevenueBasis } from "@/lib/reports/labels";
import { toCsv } from "@/lib/reports/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * CSV export.
 *
 * Raw values throughout — paisa as integers, dates as ISO, no thousands
 * separators and no "Rs". The owner or their accountant opens this in Excel
 * and needs to do arithmetic on it, which "Rs 8,450" makes impossible.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!isAdminRole(user.role)) return new Response("Forbidden", { status: 403 });

  const url = new URL(request.url);
  const tab = url.searchParams.get("tab") ?? "revenue";
  const periodKey = (url.searchParams.get("period") ?? "month") as PeriodKey;
  const basis: RevenueBasis =
    url.searchParams.get("basis") === "invoiced" ? "invoiced" : "collected";

  const period = resolvePeriod(periodKey, {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  });

  let rows: Record<string, unknown>[] = [];
  let name = "report";

  if (tab === "revenue") {
    name = "revenue";
    const byDay = await fetchRevenueByDay(period);
    rows = byDay.map((d) => ({
      day: d.day,
      invoice_count: d.invoiceCount,
      invoiced_paisa: d.invoicedPaisa,
      collected_paisa: d.collectedPaisa,
    }));
  } else if (tab === "profit") {
    name = "profit";
    const p = await fetchProfitSummary(period, basis);
    rows = [
      {
        period_from: period.from,
        period_to: period.to,
        basis: p.basis,
        revenue_paisa: p.revenuePaisa,
        parts_cost_paisa: p.partsCostPaisa,
        gross_profit_paisa: p.grossProfitPaisa,
        expenses_paisa: p.expensesPaisa,
        net_profit_paisa: p.netProfitPaisa,
      },
      ...p.expensesByCategory.map((c) => ({
        period_from: period.from,
        period_to: period.to,
        basis: p.basis,
        expense_category: c.category,
        expense_paisa: c.totalPaisa,
      })),
    ];
  } else if (tab === "receivables") {
    name = "receivables";
    const ageing = await fetchReceivablesAgeing();
    rows = ageing.map((r) => ({
      invoice_no: r.invoiceNo,
      // Explicitly ISO: the value arrives as a string once it has crossed a
      // cache boundary, and Postgres's own rendering is not what a
      // spreadsheet parses.
      issued_at: new Date(r.issuedAt).toISOString(),
      customer_name: r.customerName,
      customer_phone: r.customerPhone,
      vehicle_reg: r.vehicleReg,
      total_paisa: r.totalPaisa,
      paid_paisa: r.paidPaisa,
      balance_paisa: r.balancePaisa,
      days_outstanding: r.daysOutstanding,
      bucket: r.bucket,
    }));
  } else {
    name = "operations";
    const s = await fetchOperationsStats(period);
    rows = [
      ...s.byStatus.map((r) => ({ metric: "job_status", key: r.status, value: r.n })),
      ...s.topServices.map((r) => ({
        metric: "top_service",
        key: r.description,
        value: r.n,
      })),
      ...s.topCustomers.map((r) => ({
        metric: "top_customer",
        key: r.name,
        value: r.totalPaisa,
      })),
      ...s.busiestWeekday.map((r) => ({
        metric: "weekday",
        key: r.weekday,
        value: r.n,
      })),
      {
        metric: "average_turnaround_hours",
        key: "",
        value: s.averageTurnaroundHours ?? "",
      },
    ];
  }

  const csv = toCsv(rows);
  const filename = `assembly-line-${name}-${period.from}-to-${period.to}.csv`;

  return new Response(csv, {
    headers: {
      // The BOM makes Excel open UTF-8 correctly rather than mangling names.
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
