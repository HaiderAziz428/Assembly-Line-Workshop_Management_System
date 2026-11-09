import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Car, MessageCircle, Pencil, Plus } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCustomer } from "@/lib/actions/customers";
import { getCustomerBalance } from "@/lib/actions/invoices";
import { formatPK } from "@/lib/dates";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/jobs";
import { formatPKR } from "@/lib/money";
import { formatPhone, formatReg, toWhatsAppNumber } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata({
  params,
}: PageProps<"/customers/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await getCustomer(id);
  return { title: record?.customer.name ?? "Customer" };
}

export default async function CustomerPage({
  params,
}: PageProps<"/customers/[id]">) {
  const t = await getT();
  const { id } = await params;
  const record = await getCustomer(id);
  if (!record) notFound();

  const { customer, vehicles, recentJobs } = record;
  const balance = await getCustomerBalance(customer.id);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={customer.name}
          description={formatPhone(customer.phone)}
        />
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            render={<Link href={`/customers/${customer.id}/edit`} />}
          >
            <Pencil className="size-4" aria-hidden />
            {t("Edit")}
          </Button>
          <Button
            size="lg"
            className="h-11"
            render={
              <a
                href={`https://wa.me/${toWhatsAppNumber(customer.phone)}`}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <MessageCircle className="size-4" aria-hidden />
            {t("WhatsApp")}
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        {/* Three unpaid invoices should be obvious the moment the record
            opens — that is the whole reason to look someone up. */}
        {balance.outstandingPaisa > 0 ? (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent>
              <p className="text-xs text-muted-foreground">{t("Outstanding balance")}</p>
              <p className="text-3xl font-semibold text-destructive tabular-nums">
                {formatPKR(balance.outstandingPaisa)}
              </p>
              <ul className="mt-3 space-y-1 text-sm">
                {balance.unpaid.map((inv) => (
                  <li key={inv.id}>
                    <Link
                      href={`/invoices/${inv.id}`}
                      className="flex flex-wrap items-center gap-x-3 underline-offset-4 hover:underline"
                    >
                      <span className="font-mono text-xs text-muted-foreground">
                        {inv.invoiceNo}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatPK(inv.issuedAt)}
                      </span>
                      <span className="tabular-nums">
                        {t("{0} due", formatPKR(inv.totalPaisa - inv.paidPaisa))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("Contact")}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <Detail label={t("Phone")} value={formatPhone(customer.phone)} />
            <Detail
              label={t("Alternate phone")}
              value={customer.altPhone ? formatPhone(customer.altPhone) : null}
            />
            <Detail label={t("Address")} value={customer.address} />
            <Detail label={t("Notes")} value={customer.notes} />
          </CardContent>
        </Card>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {t("Vehicles")}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              render={<Link href={`/vehicles/new?customerId=${customer.id}`} />}
            >
              <Plus className="size-4" aria-hidden />
              {t("Add vehicle")}
            </Button>
          </div>

          {vehicles.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {t("No vehicles on this customer yet.")}
            </Card>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {vehicles.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/vehicles/${v.id}`}
                    className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted"
                  >
                    <Car
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium tabular-nums">
                        {formatReg(v.registration)}
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {v.make} {v.model}
                        {v.year ? ` · ${v.year}` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Recent jobs")}
          </h2>
          {recentJobs.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {t("No job cards for this customer yet.")}
            </Card>
          ) : (
            <Card className="overflow-hidden p-0">
              <ul className="divide-y divide-border">
                {recentJobs.map((j) => (
                  <li key={j.id}>
                    <Link
                      href={`/jobs/${j.id}`}
                      className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-muted"
                    >
                      <span className="font-mono text-xs text-muted-foreground">
                        {j.jobNo}
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatReg(j.registration)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {j.complaint}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10px] font-medium",
                          STATUS_TONE[j.status],
                        )}
                      >
                        {t(STATUS_LABEL[j.status])}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatPK(j.receivedAt)}
                      </span>
                      {j.totalPaisa !== null ? (
                        <span className="w-20 text-end font-medium tabular-nums">
                          {formatPKR(j.totalPaisa)}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">
        {value ? value : <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}
