import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { ReceivablesTable } from "@/components/domain/receivables-table";
import {
  BasisToggle,
  DayBars,
  PeriodPicker,
} from "@/components/domain/report-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  fetchOperationsStats,
  fetchProfitSummary,
  fetchReceivablesAgeing,
  fetchRevenueByDay,
  fetchRevenueSummary,
} from "@/lib/actions/reports";
import { STATUS_LABEL } from "@/lib/jobs";
import type { JobStatus } from "@/lib/db/schema";
import { formatPKR } from "@/lib/money";
import { formatDayKey, resolvePeriod, type PeriodKey } from "@/lib/periods";
import { categoryLabel } from "@/lib/settings";
import { getSettings } from "@/lib/settings-db";
import { BASIS_LABEL, type RevenueBasis } from "@/lib/reports/labels";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";
import { rich } from "@/lib/i18n/rich";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Reports") };
}

const TABS = [
  { key: "revenue", label: "Revenue" },
  { key: "profit", label: "Profit" },
  { key: "receivables", label: "Receivables" },
  { key: "operations", label: "Operations" },
] as const;

type Tab = (typeof TABS)[number]["key"];

export default async function ReportsPage({
  searchParams,
}: PageProps<"/reports">) {
  const t = await getT();
  await requireAdminPage();
  const sp = await searchParams;

  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "revenue") as Tab;
  const periodKey = (typeof sp.period === "string" ? sp.period : "month") as PeriodKey;
  const basis: RevenueBasis = sp.basis === "invoiced" ? "invoiced" : "collected";

  const period = resolvePeriod(periodKey, {
    from: typeof sp.from === "string" ? sp.from : undefined,
    to: typeof sp.to === "string" ? sp.to : undefined,
  });

  const query = new URLSearchParams({ period: periodKey, basis });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={t("Reports")}
          description={t("{0} · {1} to {2}", t(period.label), formatDayKey(period.from), formatDayKey(period.to))}
        />
        <Button
          variant="outline"
          size="lg"
          className="h-11"
          render={
            <a
              href={`/reports/export?tab=${tab}&${query.toString()}`}
              download
            />
          }
        >
          <Download className="size-4" aria-hidden />
          {t("Export CSV")}
        </Button>
      </div>

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-px" aria-label={t("Reports")}>
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/reports?tab=${item.key}&${query.toString()}`}
            aria-current={tab === item.key ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === item.key
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(item.label)}
          </Link>
        ))}
      </nav>

      {tab !== "receivables" ? (
        <div className="mb-5 space-y-3">
          <PeriodPicker active={periodKey} />
          {tab !== "operations" ? <BasisToggle active={basis} /> : null}
        </div>
      ) : null}

      {tab === "revenue" ? (
        <Revenue period={period} basis={basis} />
      ) : tab === "profit" ? (
        <Profit period={period} basis={basis} />
      ) : tab === "receivables" ? (
        <Receivables />
      ) : (
        <Operations period={period} />
      )}
    </>
  );
}

/* ── revenue ─────────────────────────────────────────────────────────── */

async function Revenue({
  period,
  basis,
}: {
  period: ReturnType<typeof resolvePeriod>;
  basis: RevenueBasis;
}) {
  const t = await getT();
  const [summary, byDay] = await Promise.all([
    fetchRevenueSummary(period),
    fetchRevenueByDay(period),
  ]);

  const change =
    basis === "collected"
      ? summary.previous.collectedChange
      : summary.previous.invoicedChange;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label={t("Collected")}
          value={formatPKR(summary.collectedPaisa)}
          sub={t("money received in this period")}
          change={basis === "collected" ? change : undefined}
          changeLabel={summary.previous.label}
          emphasis={basis === "collected"}
        />
        <Stat
          label={t("Invoiced")}
          value={formatPKR(summary.invoicedPaisa)}
          sub={t("{0} invoices issued", summary.invoiceCount)}
          change={basis === "invoiced" ? change : undefined}
          changeLabel={summary.previous.label}
          emphasis={basis === "invoiced"}
        />
        <Stat
          label={t("Outstanding")}
          value={formatPKR(summary.outstandingPaisa)}
          sub={t("owed right now, all time")}
        />
      </div>

      <DayBars
        basis={basis}
        rows={byDay.map((d) => ({
          day: d.day,
          label: formatDayKey(d.day),
          paisa: basis === "collected" ? d.collectedPaisa : d.invoicedPaisa,
        }))}
      />

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border text-start text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">{t("Date")}</th>
                <th className="w-24 px-2 py-2 text-end font-medium">{t("Invoices")}</th>
                <th className="w-32 px-2 py-2 text-end font-medium">{t("Invoiced")}</th>
                <th className="w-32 px-2 py-2 text-end font-medium">{t("Collected")}</th>
                <th className="w-32 px-4 py-2 text-end font-medium">{t("Average")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {byDay.map((d) => (
                <tr key={d.day}>
                  <td className="px-4 py-2 tabular-nums">{formatDayKey(d.day)}</td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {d.invoiceCount}
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {formatPKR(d.invoicedPaisa)}
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {formatPKR(d.collectedPaisa)}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums text-muted-foreground">
                    {d.invoiceCount > 0
                      ? formatPKR(Math.round(d.invoicedPaisa / d.invoiceCount))
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ── profit ──────────────────────────────────────────────────────────── */

async function Profit({
  period,
  basis,
}: {
  period: ReturnType<typeof resolvePeriod>;
  basis: RevenueBasis;
}) {
  const t = await getT();
  const [p, settings] = await Promise.all([
    fetchProfitSummary(period, basis),
    getSettings(),
  ]);

  const steps = [
    { label: t("Revenue ({0})", t(BASIS_LABEL[basis]).toLowerCase()), paisa: p.revenuePaisa },
    { label: "Parts cost", paisa: -p.partsCostPaisa },
    { label: "Gross profit", paisa: p.grossProfitPaisa, strong: true },
    { label: "Expenses", paisa: -p.expensesPaisa },
    { label: "Net profit", paisa: p.netProfitPaisa, strong: true, final: true },
  ];

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="divide-y divide-border">
          {steps.map((s) => (
            <div
              key={s.label}
              className={cn(
                "flex items-center justify-between py-2.5",
                s.strong && "font-semibold",
                s.final && "text-lg",
              )}
            >
              <span>{t(s.label)}</span>
              <span
                className={cn(
                  "tabular-nums",
                  s.paisa < 0 && !s.strong && "text-muted-foreground",
                  s.final && s.paisa < 0 && "text-destructive",
                )}
              >
                {s.paisa < 0 && !s.strong ? "− " : ""}
                {formatPKR(Math.abs(s.paisa))}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Say what the number means rather than leaving it to be assumed. */}
      <Card className="bg-muted/40">
        <CardContent className="space-y-1 text-xs text-muted-foreground">
          <p>
            {rich(t("Gross profit is revenue minus {0} cost. Labour has no direct cost in this model — mechanic hours are not tracked, so this is not a fully costed figure."), <strong>{t("parts")}</strong>)}
          </p>
          {basis === "collected" ? (
            <p>
              {t("Parts cost is attributed to the invoice’s issue date, not the day the money arrived. Matching the two exactly is an accounting exercise; this is an approximation, stated plainly.")}
            </p>
          ) : null}
          <p>
            {t("Parts are costed on the job card and never entered as expenses — recording them twice would halve the apparent profit.")}
          </p>
          {p.partsWithoutCost > 0 ? (
            <p className="text-amber-700 dark:text-amber-300">
              {t("{0} part{1} no cost recorded, so profit reads higher than it is.", p.partsWithoutCost, p.partsWithoutCost === 1 ? t(" has") : t("s have"))}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {p.expensesByCategory.length > 0 ? (
        <Card className="overflow-hidden p-0">
          <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
            {t("Expenses by category")}
          </p>
          <ul className="divide-y divide-border">
            {p.expensesByCategory.map((c) => (
              <li
                key={c.category}
                className="flex items-center justify-between px-4 py-2 text-sm"
              >
                <span>{categoryLabel(c.category, settings.expenseCategories)}</span>
                <span className="tabular-nums">{formatPKR(c.totalPaisa)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

/* ── receivables ─────────────────────────────────────────────────────── */

async function Receivables() {
  const t = await getT();
  const rows = await fetchReceivablesAgeing();

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("Every unpaid and part-paid invoice, oldest first. Not period-bound — this is what is owed right now.")}
      </p>
      <ReceivablesTable rows={rows} />
    </>
  );
}

/* ── operations ──────────────────────────────────────────────────────── */

async function Operations({
  period,
}: {
  period: ReturnType<typeof resolvePeriod>;
}) {
  const t = await getT();
  const s = await fetchOperationsStats(period);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">{t("Jobs by status")}</p>
          <ul className="space-y-1 text-sm">
            {s.byStatus.length === 0 ? (
              <li className="text-muted-foreground">{t("No jobs in this period.")}</li>
            ) : (
              s.byStatus.map((r) => (
                <li key={r.status} className="flex justify-between">
                  <span>{t(STATUS_LABEL[r.status as JobStatus]) ?? r.status}</span>
                  <span className="tabular-nums">{r.n}</span>
                </li>
              ))
            )}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            {t("Average turnaround")}
          </p>
          <p className="text-2xl font-semibold tabular-nums">
            {s.averageTurnaroundHours === null ? "—" : s.averageTurnaroundHours >= 24 ? t("{0} days", (s.averageTurnaroundHours / 24).toFixed(1)) : t("{0} hours", s.averageTurnaroundHours)}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("From arrival to delivery, for cars delivered in this period.")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">{t("Busiest weekday")}</p>
          <ul className="space-y-1 text-sm">
            {s.busiestWeekday.length === 0 ? (
              <li className="text-muted-foreground">{t("Nothing yet.")}</li>
            ) : (
              s.busiestWeekday.map((r) => (
                <li key={r.weekday} className="flex justify-between">
                  <span>{r.weekday}</span>
                  <span className="tabular-nums">{r.n}</span>
                </li>
              ))
            )}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">
            {t("Top services by frequency")}
          </p>
          <ol className="space-y-1 text-sm">
            {s.topServices.map((r) => (
              <li key={r.description} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{r.description}</span>
                <span className="tabular-nums">{r.n}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">
            {t("Top customers by spend (invoiced)")}
          </p>
          <ol className="space-y-1 text-sm">
            {s.topCustomers.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <Link
                  href={`/customers/${r.id}`}
                  className="min-w-0 truncate underline-offset-4 hover:underline"
                >
                  {r.name}
                </Link>
                <span className="tabular-nums">{formatPKR(r.totalPaisa)}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

async function Stat({
  label,
  value,
  sub,
  change,
  changeLabel,
  emphasis,
}: {
  label: string;
  value: string;
  sub?: string;
  change?: number | null;
  changeLabel?: string;
  emphasis?: boolean;
}) {
  const t = await getT();
  return (
    <Card className={cn("p-4", emphasis && "border-foreground/30")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {change !== undefined ? (
        <p
          className={cn(
            "text-xs tabular-nums",
            change === null
              ? "text-muted-foreground"
              : change >= 0
                ? "text-emerald-700 dark:text-emerald-300"
                : "text-destructive",
          )}
        >
          {change === null ? t("no {0} to compare", changeLabel) : t("{0}{1}% vs {2}", change >= 0 ? "+" : "", change, changeLabel)}
        </p>
      ) : null}
      {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
    </Card>
  );
}
