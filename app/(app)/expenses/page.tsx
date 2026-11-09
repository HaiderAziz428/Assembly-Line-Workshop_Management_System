import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listExpenses } from "@/lib/actions/expenses";
import { expenseCategoryTone } from "@/lib/expenses";
import { formatPKR } from "@/lib/money";
import {
  addMonths,
  endOfMonth,
  formatDayKey,
  isDayKey,
  startOfMonth,
  todayPK,
} from "@/lib/periods";
import { categoryLabel } from "@/lib/settings";
import { getSettings } from "@/lib/settings-db";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Expenses") };
}

const MONTH_LABEL = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

function monthName(day: string) {
  const [y, m] = day.split("-").map(Number);
  return MONTH_LABEL.format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, 1)));
}

export default async function ExpensesPage({
  searchParams,
}: PageProps<"/expenses">) {
  const t = await getT();
  await requireAdminPage();
  const { month, category } = await searchParams;

  const anchor =
    typeof month === "string" && isDayKey(month) ? month : todayPK();
  const from = startOfMonth(anchor);
  const to = endOfMonth(anchor);

  const settings = await getSettings();

  // Only a category Settings currently offers may filter the list; anything
  // else in the query string is ignored rather than returning nothing.
  const active =
    typeof category === "string" &&
    settings.expenseCategories.some((c) => c.slug === category)
      ? category
      : undefined;

  const { rows, totalPaisa, byCategory } = await listExpenses({
    from,
    to,
    category: active,
  });

  const label = (slug: string) =>
    categoryLabel(slug, settings.expenseCategories);

  const prev = startOfMonth(addMonths(from, -1));
  const next = startOfMonth(addMonths(from, 1));
  const isCurrentMonth = from === startOfMonth(todayPK());

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={t("Expenses")}
          description={t("What the workshop spends. Parts are costed on the job card, not here.")}
        />
        <Button size="lg" className="h-11" render={<Link href="/expenses/new" />}>
          <Plus className="size-4" aria-hidden />
          {t("Record expense")}
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex items-center gap-2" aria-label={t("Month")}>
          <Link
            href={`/expenses?month=${prev}${active ? `&category=${active}` : ""}`}
            className="rounded-lg border border-border px-3 py-2 text-sm"
          >
            ← {monthName(prev)}
          </Link>
          <span className="text-sm font-medium">{monthName(from)}</span>
          {!isCurrentMonth ? (
            <Link
              href={`/expenses?month=${next}${active ? `&category=${active}` : ""}`}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            >
              {monthName(next)} →
            </Link>
          ) : null}
        </nav>

        <Card className="px-4 py-2">
          <span className="text-xs text-muted-foreground">
            {t("{0} total", monthName(from))}
          </span>
          <span className="ms-3 text-lg font-semibold tabular-nums">
            {formatPKR(totalPaisa)}
          </span>
        </Card>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <Chip href={`/expenses?month=${from}`} active={!active}>
          {t("All")}
        </Chip>
        {byCategory
          .slice()
          .sort((a, b) => b.totalPaisa - a.totalPaisa)
          .map((c) => (
            <Chip
              key={c.category}
              href={`/expenses?month=${from}&category=${c.category}`}
              active={active === c.category}
            >
              {label(c.category)} · {formatPKR(c.totalPaisa)}
            </Chip>
          ))}
      </div>

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {t("Nothing recorded for {0}.", monthName(from))}</Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {rows.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/expenses/${e.id}`}
                  className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted"
                >
                  <span className="w-20 text-xs text-muted-foreground tabular-nums">
                    {formatDayKey(e.spentOn)}
                  </span>
                  <span
                    className={cn(
                      "rounded px-2 py-0.5 text-[11px] font-medium",
                      expenseCategoryTone(e.category),
                    )}
                  >
                    {label(e.category)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {e.description}
                    {e.vendor ? (
                      <span className="text-muted-foreground"> · {e.vendor}</span>
                    ) : null}
                  </span>
                  <span className="w-28 text-end font-medium tabular-nums">
                    {formatPKR(e.amountPaisa)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border text-muted-foreground",
      )}
    >
      {children}
    </Link>
  );
}
