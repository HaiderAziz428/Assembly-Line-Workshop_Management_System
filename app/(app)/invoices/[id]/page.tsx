import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, Printer } from "lucide-react";

import { InvoiceActions } from "@/components/domain/invoice-actions";
import { MarginPanel } from "@/components/domain/margin-panel";
import { PageHeader } from "@/components/domain/page-header";
import { PaymentLedger } from "@/components/domain/payment-ledger";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getInvoice } from "@/lib/actions/invoices";
import { getInvoiceMargin } from "@/lib/actions/stock";
import { getCurrentUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { formatPK } from "@/lib/dates";
import { INVOICE_STATUS_LABEL, INVOICE_STATUS_TONE } from "@/lib/invoices";
import { formatPKR } from "@/lib/money";
import { formatPhone, formatReg } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";
import { rich } from "@/lib/i18n/rich";

export async function generateMetadata({
  params,
}: PageProps<"/invoices/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await getInvoice(id);
  return { title: record?.invoice.invoiceNo ?? "Invoice" };
}

export default async function InvoicePage({
  params,
}: PageProps<"/invoices/[id]">) {
  const t = await getT();
  const { id } = await params;
  const record = await getInvoice(id);
  if (!record) notFound();

  const { invoice, lines, payments, paidPaisa, balancePaisa } = record;
  const voided = Boolean(invoice.voidedAt);
  const publicPath = `/api/invoice/${invoice.publicToken}`;
  // Internal only — the public route and the PDF never see this.
  const user = await getCurrentUser();
  const admin = isAdminRole(user.role);
  const margin = admin ? await getInvoiceMargin(invoice.jobCardId) : null;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={invoice.invoiceNo}
          description={t("Issued {0} · {1}", formatPK(invoice.issuedAt), formatReg(invoice.vehicleReg))}
        />
        <span
          className={cn(
            "rounded px-2.5 py-1 text-sm font-medium",
            INVOICE_STATUS_TONE[invoice.status],
          )}
        >
          {t(INVOICE_STATUS_LABEL[invoice.status])}
        </span>
      </div>

      {voided ? (
        <p className="mb-4 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {rich(t("{0}{1}{2}. It is excluded from receivables and cannot take payments."), <span className="font-medium">{t("Voided")}</span>, invoice.voidedAt ? t(" on {0}", formatPK(invoice.voidedAt)) : "", invoice.voidReason ? ` — ${invoice.voidReason}` : "")}
        </p>
      ) : null}

      <div className="space-y-6">
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">{t("Bill to")}</p>
              <Link
                href={`/customers/${invoice.customerId}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {invoice.customerName}
              </Link>
              <p className="text-sm text-muted-foreground tabular-nums">
                {formatPhone(invoice.customerPhone)}
              </p>
              {/* These are the values as they were at issue. */}
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t("As recorded when the invoice was issued")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("Vehicle")}</p>
              <Link
                href={`/vehicles/${invoice.vehicleId}`}
                className="font-medium tabular-nums underline-offset-4 hover:underline"
              >
                {formatReg(invoice.vehicleReg)}
              </Link>
              <p className="text-sm text-muted-foreground">
                {invoice.vehicleDesc}
                {invoice.odometerKm ? t(" · {0} km", invoice.odometerKm.toLocaleString()) : ""}
              </p>
              <Link
                href={`/jobs/${invoice.jobCardId}`}
                className="mt-1 inline-block text-[11px] underline underline-offset-2"
              >
                {t("View job card")}
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden p-0">
          <div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">{t("Description")}</th>
                  <th className="hidden w-16 px-2 py-2 text-end font-medium sm:table-cell">
                    {t("Qty")}
                  </th>
                  <th className="hidden w-24 px-2 py-2 text-end font-medium sm:table-cell">
                    {t("Rate")}
                  </th>
                  <th className="w-28 px-4 py-2 text-end font-medium">{t("Amount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-4 py-2">
                      {line.description}
                      <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">
                        {Number(line.qty)} × {formatPKR(line.unitPricePaisa)}
                      </span>
                    </td>
                    <td className="hidden px-2 py-2 text-end tabular-nums sm:table-cell">
                      {Number(line.qty)}
                    </td>
                    <td className="hidden px-2 py-2 text-end tabular-nums sm:table-cell">
                      {formatPKR(line.unitPricePaisa)}
                    </td>
                    <td className="px-4 py-2 text-end tabular-nums">
                      {formatPKR(line.lineTotalPaisa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-border px-4 py-3">
            <dl className="ms-auto max-w-xs space-y-1 text-sm">
              <Row label={t("Subtotal")} value={formatPKR(invoice.subtotalPaisa)} />
              {invoice.discountPaisa > 0 ? (
                <Row
                  label={t("Discount")}
                  value={`− ${formatPKR(invoice.discountPaisa)}`}
                />
              ) : null}
              {invoice.taxPaisa > 0 ? (
                <Row label={t("Tax")} value={formatPKR(invoice.taxPaisa)} />
              ) : null}
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <dt>{t("Total")}</dt>
                <dd className="tabular-nums">{formatPKR(invoice.totalPaisa)}</dd>
              </div>
              {paidPaisa > 0 ? (
                <Row label={t("Paid")} value={formatPKR(paidPaisa)} />
              ) : null}
              {!voided && balancePaisa > 0 ? (
                <div className="mt-2 flex justify-between rounded-lg bg-primary px-3 py-2 text-base font-semibold text-primary-foreground">
                  <dt>{t("Balance")}</dt>
                  <dd className="tabular-nums">{formatPKR(balancePaisa)}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </Card>

        {margin ? (
          <section>
            <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {t("Margin")}
            </h2>
            <MarginPanel margin={margin} />
          </section>
        ) : null}

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Payments")}
          </h2>
          <PaymentLedger
            invoiceId={invoice.id}
            payments={payments}
            totalPaisa={invoice.totalPaisa}
            balancePaisa={balancePaisa}
            voided={voided}
          />
        </section>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Send and share")}
          </h2>
          <Card>
            <CardContent className="flex flex-wrap gap-2">
              <InvoiceActions
                invoiceId={invoice.id}
                invoiceNo={invoice.invoiceNo}
                publicToken={invoice.publicToken}
                customerPhone={invoice.customerPhone}
                vehicleReg={invoice.vehicleReg}
                vehicleDesc={invoice.vehicleDesc}
                totalPaisa={invoice.totalPaisa}
                paidPaisa={paidPaisa}
                voided={voided}
                canVoid={admin}
              />

              <Button
                variant="outline"
                render={<a href={`${publicPath}/pdf`} target="_blank" rel="noopener noreferrer" />}
              >
                <Download className="size-4" aria-hidden />
                {t("Download PDF")}
              </Button>

              <Button
                variant="outline"
                render={<a href={publicPath} target="_blank" rel="noopener noreferrer" />}
              >
                <ExternalLink className="size-4" aria-hidden />
                {t("Customer view")}
              </Button>

              <Button
                variant="outline"
                render={<a href={`${publicPath}/pdf`} target="_blank" rel="noopener noreferrer" />}
              >
                <Printer className="size-4" aria-hidden />
                {t("Print")}
              </Button>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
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
