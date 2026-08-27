import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Car, MessageCircle, Pencil, Plus } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCustomer } from "@/lib/actions/customers";
import { formatPhone, formatReg, toWhatsAppNumber } from "@/lib/phone";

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
  const { id } = await params;
  const record = await getCustomer(id);
  if (!record) notFound();

  const { customer, vehicles } = record;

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
            Edit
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
            WhatsApp
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Contact
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <Detail label="Phone" value={formatPhone(customer.phone)} />
            <Detail
              label="Alternate phone"
              value={customer.altPhone ? formatPhone(customer.altPhone) : null}
            />
            <Detail label="Address" value={customer.address} />
            <Detail label="Notes" value={customer.notes} />
          </CardContent>
        </Card>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Vehicles
            </h2>
            <Button
              variant="ghost"
              size="sm"
              render={<Link href={`/vehicles/new?customerId=${customer.id}`} />}
            >
              <Plus className="size-4" aria-hidden />
              Add vehicle
            </Button>
          </div>

          {vehicles.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              No vehicles on this customer yet.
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
            Recent jobs
          </h2>
          <PhasePlaceholder phase="Phase 2" />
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
