import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";

import { getInvoiceByToken } from "@/lib/actions/invoices";
import { formatPK } from "@/lib/dates";
import { INVOICE_STATUS_LABEL, METHOD_LABEL } from "@/lib/invoices";
import { formatPKR } from "@/lib/money";
import { getSettings } from "@/lib/settings-db";
import { formatPhone, formatReg } from "@/lib/phone";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Never indexable — this URL is a bearer credential. */
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The customer's view of their invoice. No login: they open this weeks later
 * from a WhatsApp message on a phone, and the token is the only credential.
 */
export default async function PublicInvoicePage({
  params,
}: PageProps<"/api/invoice/[token]">) {
  const limited = rateLimit(`view:${clientKey(await headers())}`, {
    limit: 40,
    windowMs: 60_000,
  });
  if (!limited.ok) notFound();

  const { token } = await params;
  const [record, settings] = await Promise.all([
    getInvoiceByToken(token),
    getSettings(),
  ]);

  // A wrong token gets the same answer as a missing one.
  if (!record) notFound();

  const { invoice, lines, payments, paidPaisa, balancePaisa } = record;
  const voided = Boolean(invoice.voidedAt);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <header className="flex flex-wrap items-start justify-between gap-4 bg-navy px-6 py-5 text-paper">
          <div>
            <p className="font-display text-2xl leading-none tracking-wide">
              {settings.workshopName.toUpperCase()}
            </p>
            <p className="mt-1 font-condensed text-[10px] uppercase tracking-[0.22em] opacity-60">
              Car Workshop — Multan
            </p>
            <p className="mt-2 text-xs opacity-60">{settings.workshopAddress}</p>
            <p className="text-xs opacity-60">{settings.workshopPhone}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-[0.2em] opacity-60">Invoice</p>
            <p className="font-mono text-lg font-semibold">{invoice.invoiceNo}</p>
            <p className="text-xs opacity-60">{formatPK(invoice.issuedAt)}</p>
          </div>
        </header>

        {voided ? (
          <p className="bg-destructive/15 px-6 py-3 text-sm font-medium text-destructive">
            This invoice has been voided
            {invoice.voidReason ? ` — ${invoice.voidReason}` : ""}. It is not
            payable.
          </p>
        ) : null}

        <section className="grid gap-4 px-6 py-5 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Bill to</p>
            <p className="font-medium">{invoice.customerName}</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatPhone(invoice.customerPhone)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Vehicle</p>
            <p className="font-medium tabular-nums">
              {formatReg(invoice.vehicleReg)}
            </p>
            <p className="text-sm text-muted-foreground">
              {invoice.vehicleDesc}
              {invoice.odometerKm
                ? ` · ${invoice.odometerKm.toLocaleString()} km`
                : ""}
            </p>
          </div>
        </section>

        {/* Qty and Rate collapse into the description on a phone. Amount is
            the number the customer is looking for and must never be the
            column that scrolls off the edge. */}
        <div className="border-t border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-6 py-2 font-medium">Description</th>
                <th className="hidden w-16 px-2 py-2 text-right font-medium sm:table-cell">
                  Qty
                </th>
                <th className="hidden w-24 px-2 py-2 text-right font-medium sm:table-cell">
                  Rate
                </th>
                <th className="w-28 px-6 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lines.map((line) => (
                <tr key={line.id}>
                  <td className="px-6 py-2">
                    {line.description}
                    <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">
                      {Number(line.qty)} × {formatPKR(line.unitPricePaisa)}
                    </span>
                  </td>
                  <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">
                    {Number(line.qty)}
                  </td>
                  <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">
                    {formatPKR(line.unitPricePaisa)}
                  </td>
                  <td className="px-6 py-2 text-right tabular-nums">
                    {formatPKR(line.lineTotalPaisa)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="border-t border-border px-6 py-4">
          <dl className="ml-auto max-w-xs space-y-1 text-sm">
            <Row label="Subtotal" value={formatPKR(invoice.subtotalPaisa)} />
            {invoice.discountPaisa > 0 ? (
              <Row label="Discount" value={`− ${formatPKR(invoice.discountPaisa)}`} />
            ) : null}
            {invoice.taxPaisa > 0 ? (
              <Row label="Tax" value={formatPKR(invoice.taxPaisa)} />
            ) : null}
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatPKR(invoice.totalPaisa)}</dd>
            </div>
            {paidPaisa > 0 ? <Row label="Paid" value={formatPKR(paidPaisa)} /> : null}
            {!voided && balancePaisa > 0 ? (
              <div className="mt-2 flex justify-between rounded-lg bg-primary px-3 py-2 text-base font-semibold text-primary-foreground">
                <dt>Balance due</dt>
                <dd className="tabular-nums">{formatPKR(balancePaisa)}</dd>
              </div>
            ) : null}
            {!voided && balancePaisa === 0 ? (
              <p className="mt-2 rounded-lg bg-emerald-100 px-3 py-2 text-center text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                Paid in full — thank you
              </p>
            ) : null}
          </dl>
        </section>

        {payments.length > 0 ? (
          <section className="border-t border-border px-6 py-4">
            <h2 className="mb-2 font-condensed text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Payments
            </h2>
            <ul className="space-y-1 text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap gap-x-4 tabular-nums">
                  <span className="text-muted-foreground">
                    {formatPK(p.receivedAt)}
                  </span>
                  <span>{METHOD_LABEL[p.method]}</span>
                  <span className="font-medium">{formatPKR(p.amountPaisa)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-6 py-4">
          <p className="text-xs text-muted-foreground">
            {INVOICE_STATUS_LABEL[invoice.status]} · {settings.workshopName} ·{" "}
            {settings.workshopPhone}
          </p>
          <a
            href={`/api/invoice/${token}/pdf`}
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Download PDF
          </a>
        </footer>
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
