import type { Metadata } from "next";

import { requireAdminPage } from "@/lib/auth-guard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { StockControls } from "@/components/domain/stock-controls";
import { StockItemForm } from "@/components/domain/stock-item-form";
import { Card, CardContent } from "@/components/ui/card";
import { getStockItem } from "@/lib/actions/stock";
import { formatPK } from "@/lib/dates";
import { formatPKR } from "@/lib/money";
import {
  CATEGORY_LABEL,
  REASON_LABEL,
  stockLevel,
  UNIT_LABEL,
} from "@/lib/stock";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata({
  params,
}: PageProps<"/stock/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await getStockItem(id);
  return { title: record?.item.name ?? "Stock item" };
}

export default async function StockItemPage({
  params,
}: PageProps<"/stock/[id]">) {
  const t = await getT();
  await requireAdminPage();
  const { id } = await params;
  const record = await getStockItem(id);
  if (!record) notFound();

  const { item, movements, unitsSold, averageCostPaisa } = record;
  const level = stockLevel(item.qtyOnHand, item.reorderLevel);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={item.name}
        description={item.category ? t(CATEGORY_LABEL[item.category]) : undefined}
      />

      {level === "negative" ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4" aria-hidden />
          {t("The shelf is showing {0}. More went out than was booked in — count it and adjust.", item.qtyOnHand)}
        </p>
      ) : level === "low" ? (
        <p className="mb-4 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t("At or below the reorder level of {0}.", item.reorderLevel)}</p>
      ) : null}

      <div className="space-y-6">
        <Card>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Fact
                label={t("On hand")}
                value={`${item.qtyOnHand} ${UNIT_LABEL[item.unit]}`}
                tone={
                  level === "negative"
                    ? "text-destructive"
                    : level === "low"
                      ? "text-amber-700 dark:text-amber-300"
                      : undefined
                }
              />
              <Fact label={t("Reorder at")} value={String(item.reorderLevel)} />
              <Fact
                label={t("Last cost")}
                value={item.lastCostPaisa === null ? "—" : formatPKR(item.lastCostPaisa)}
              />
              <Fact label={t("Sale price")} value={formatPKR(item.salePricePaisa)} />
              <Fact label={t("Units sold")} value={String(unitsSold)} />
              <Fact
                label={t("Average cost")}
                value={averageCostPaisa === null ? "—" : formatPKR(averageCostPaisa)}
              />
              <Fact
                label={t("Margin per unit")}
                value={
                  item.lastCostPaisa === null
                    ? "—"
                    : formatPKR(item.salePricePaisa - item.lastCostPaisa)
                }
              />
              <Fact
                label={t("Value on shelf")}
                value={
                  item.lastCostPaisa === null
                    ? "—"
                    : formatPKR(
                        Math.round(item.lastCostPaisa * Math.max(0, item.qtyOnHand)),
                      )
                }
              />
            </dl>

            <div className="border-t border-border pt-4">
              <StockControls
                itemId={item.id}
                unit={item.unit}
                qtyOnHand={item.qtyOnHand}
                lastCostPaisa={item.lastCostPaisa}
              />
            </div>
          </CardContent>
        </Card>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Movements")}
          </h2>
          {/* The answer to "where did eight litres of oil go". */}
          <Card className="overflow-hidden p-0">
            {movements.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                {t("Nothing has moved yet.")}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {movements.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
                  >
                    <span className="w-24 text-muted-foreground tabular-nums">
                      {formatPK(m.createdAt)}
                    </span>
                    <span
                      className={cn(
                        "w-16 text-end font-medium tabular-nums",
                        m.delta > 0
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-destructive",
                      )}
                    >
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </span>
                    <span className="w-32">{t(REASON_LABEL[m.reason])}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {m.jobNo && m.jobCardId ? (
                        <Link
                          href={`/jobs/${m.jobCardId}`}
                          className="underline underline-offset-2"
                        >
                          {m.jobNo}
                        </Link>
                      ) : (
                        (m.vendor ?? m.note ?? "")
                      )}
                    </span>
                    <span className="w-24 text-end text-xs text-muted-foreground tabular-nums">
                      {m.unitCostPaisa === null ? "" : formatPKR(m.unitCostPaisa)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Item details")}
          </h2>
          <Card>
            <CardContent>
              <StockItemForm item={item} />
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}

function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 font-medium tabular-nums", tone)}>{value}</dd>
    </div>
  );
}
