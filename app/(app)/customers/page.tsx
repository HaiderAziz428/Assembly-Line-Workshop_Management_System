import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listCustomers } from "@/lib/actions/customers";
import { formatPhone } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Customers") };
}

export default async function CustomersPage({
  searchParams,
}: PageProps<"/customers">) {
  const t = await getT();
  const { page } = await searchParams;
  const current = Number(typeof page === "string" ? page : "1") || 1;

  const { rows, total, pageCount } = await listCustomers(current);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={t("Customers")}
          description={
            total === 0 ? t("No customers yet.") : t("{0} {1}, most recently active first.", total, total === 1 ? t("customer") : t("customers"))
          }
        />
        <Button
          size="lg"
          className="h-11"
          render={<Link href="/customers/new" />}
        >
          <Plus className="size-4" aria-hidden />
          {t("Add customer")}
        </Button>
      </div>

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {t("No customers yet. Add the first one as the car arrives.")}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          {/* A table on desktop, stacked rows on a phone — the counter reads
              this one-handed while the customer is standing there. */}
          <ul className="divide-y divide-border">
            {rows.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/customers/${c.id}`}
                  className="flex min-h-14 items-center gap-4 px-4 py-3 transition-colors hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block truncate text-sm text-muted-foreground tabular-nums sm:hidden">
                      {formatPhone(c.phone)}
                    </span>
                  </span>
                  <span className="hidden w-40 shrink-0 text-sm text-muted-foreground tabular-nums sm:block">
                    {formatPhone(c.phone)}
                  </span>
                  <span className="w-24 shrink-0 text-end text-sm text-muted-foreground">
                    {c.vehicleCount} {c.vehicleCount === 1 ? t("vehicle") : t("vehicles")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {pageCount > 1 ? (
        <nav
          className="mt-4 flex items-center justify-between"
          aria-label={t("Pagination")}
        >
          <PageLink page={current - 1} disabled={current <= 1}>
            {t("Previous")}
          </PageLink>
          <span className="text-sm text-muted-foreground">
            {t("Page {0} of {1}", current, pageCount)}
          </span>
          <PageLink page={current + 1} disabled={current >= pageCount}>
            {t("Next")}
          </PageLink>
        </nav>
      ) : null}
    </>
  );
}

function PageLink({
  page,
  disabled,
  children,
}: {
  page: number;
  disabled: boolean;
  children: React.ReactNode;
}) {
  if (disabled) {
    return (
      <span className="inline-flex min-h-11 items-center text-sm text-muted-foreground opacity-40">{children}</span>
    );
  }
  return (
    <Link
      href={`/customers?page=${page}`}
      className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
    >
      {children}
    </Link>
  );
}
