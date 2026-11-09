import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/domain/page-header";
import { Card } from "@/components/ui/card";
import { getReceivables, listInvoices } from "@/lib/actions/invoices";
import { formatPK, PK_TIMEZONE } from "@/lib/dates";
import type { InvoiceStatus } from "@/lib/db/schema";
import { INVOICE_STATUS_LABEL, INVOICE_STATUS_TONE } from "@/lib/invoices";
import { formatPKR } from "@/lib/money";
import { formatReg } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Invoices") };
}

const FILTERS = [
  { key: "outstanding", label: "Outstanding" },
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "void", label: "Void" },
] as const;

/** The current calendar month in Multan, as an instant range. */
function monthRange(): { from: Date; to: Date; label: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PK_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value);

  // PK is UTC+5 with no daylight saving, so the boundary is a fixed offset.
  const from = new Date(Date.UTC(year, month - 1, 1, -5, 0, 0));
  const to = new Date(Date.UTC(year, month, 1, -5, 0, 0) - 1);
  const label = new Intl.DateTimeFormat("en-GB", {
    timeZone: PK_TIMEZONE,
    month: "long",
  }).format(now);

  return { from, to, label };
}

export default async function InvoicesPage({
  searchParams,
}: PageProps<"/invoices">) {
  const t = await getT();
  await requireAdminPage();
  const { filter } = await searchParams;
  const active = typeof filter === "string" ? filter : "outstanding";
  const month = monthRange();

  const [rows, totals] = await Promise.all([
    listInvoices({
      status:
        active === "all"
          ? undefined
          : active === "outstanding"
            ? "outstanding"
            : (active as InvoiceStatus),
    }),
    getReceivables(month),
  ]);

  return (
    <>
      <PageHeader
        title={t("Invoices")}
        description={t("Who owes what. Outstanding first, oldest first.")}
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat
          label={t("Outstanding")}
          value={formatPKR(totals.outstandingPaisa)}
          sub={`${totals.outstandingCount} ${totals.outstandingCount === 1 ? t("invoice") : t("invoices")}`}
          emphasis={totals.outstandingPaisa > 0}
        />
        <Stat
          label={t("Collected in {0}", t(month.label))}
          value={formatPKR(totals.collectedPaisa)}
        />
        <Stat
          label={t("Issued in {0}", t(month.label))}
          value={String(totals.issuedCount)}
        />
      </div>

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-px" aria-label={t("Invoice filters")}>
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/invoices?filter=${f.key}`}
            aria-current={active === f.key ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              active === f.key
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(f.label)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {active === "outstanding" ? t("Nothing outstanding. Everything issued has been paid.") : t("No invoices here yet.")}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {rows.map((inv) => {
              const balance = Math.max(0, inv.totalPaisa - inv.paidPaisa);
              const owing = !inv.voidedAt && balance > 0;
              return (
                <li key={inv.id}>
                  <Link
                    href={`/invoices/${inv.id}`}
                    className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted"
                  >
                    <span className="font-mono text-xs text-muted-foreground">
                      {inv.invoiceNo}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatReg(inv.vehicleReg)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                      {inv.customerName}
                    </span>
                    <span
                      className={cn(
                        "rounded px-2 py-0.5 text-[11px] font-medium",
                        INVOICE_STATUS_TONE[inv.status],
                      )}
                    >
                      {t(INVOICE_STATUS_LABEL[inv.status])}
                    </span>
                    <span className="w-24 text-end text-xs text-muted-foreground tabular-nums">
                      {formatPK(inv.issuedAt)}
                    </span>
                    <span className="w-28 text-end tabular-nums">
                      <span className="block text-sm font-medium">
                        {formatPKR(inv.totalPaisa)}
                      </span>
                      {owing ? (
                        <span className="block text-xs text-destructive">
                          {t("{0} due", formatPKR(balance))}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  emphasis,
}: {
  label: string;
  value: string;
  sub?: string;
  emphasis?: boolean;
}) {
  return (
    <Card className={cn("p-4", emphasis && "border-destructive/40")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          emphasis && "text-destructive",
        )}
      >
        {value}
      </p>
      {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
    </Card>
  );
}
