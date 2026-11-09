import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listStock } from "@/lib/actions/stock";
import { formatPKR } from "@/lib/money";
import {
  CATEGORY_LABEL,
  stockLevel,
  stockValuePaisa,
  UNIT_LABEL,
} from "@/lib/stock";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Stock") };
}

export default async function StockPage() {
  const t = await getT();
  await requireAdminPage();
  const rows = await listStock();

  const low = rows.filter(
    (r) => stockLevel(r.qtyOnHand, r.reorderLevel) !== "ok",
  ).length;
  const value = stockValuePaisa(rows);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={t("Stock")}
          description={t("What is on the shelf. Anything low sits at the top.")}
        />
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            render={<Link href="/stock/alerts" />}
          >
            <AlertTriangle className="size-4" aria-hidden />
            {t("Alerts")}
          </Button>
          <Button size="lg" className="h-11" render={<Link href="/stock/new" />}>
            <Plus className="size-4" aria-hidden />
            {t("Add item")}
          </Button>
        </div>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label={t("Items")} value={String(rows.length)} />
        <Stat label={t("Need reordering")} value={String(low)} emphasis={low > 0} />
        <Stat label={t("Value at last cost")} value={formatPKR(value)} />
      </div>

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {t("Nothing on the shelf yet. Add the consumables you keep in stock — or add a market part to a job card and promote it from there.")}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">{t("Item")}</th>
                  <th className="w-24 px-2 py-2 text-end font-medium">{t("On hand")}</th>
                  <th className="w-20 px-2 py-2 text-end font-medium">{t("Reorder")}</th>
                  <th className="w-24 px-2 py-2 text-end font-medium">{t("Last cost")}</th>
                  <th className="w-24 px-4 py-2 text-end font-medium">{t("Price")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const level = stockLevel(r.qtyOnHand, r.reorderLevel);
                  return (
                    <tr
                      key={r.id}
                      className={cn(
                        level === "negative" && "bg-destructive/10",
                        level === "low" && "bg-amber-50 dark:bg-amber-950/30",
                      )}
                    >
                      <td className="px-4 py-2">
                        <Link
                          href={`/stock/${r.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {r.name}
                        </Link>
                        {r.category ? (
                          <span className="block text-xs text-muted-foreground">
                            {t(CATEGORY_LABEL[r.category])}
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={cn(
                          "px-2 py-2 text-end font-medium tabular-nums",
                          level === "negative" && "text-destructive",
                          level === "low" && "text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {r.qtyOnHand} {t(UNIT_LABEL[r.unit])}
                      </td>
                      <td className="px-2 py-2 text-end text-muted-foreground tabular-nums">
                        {r.reorderLevel}
                      </td>
                      <td className="px-2 py-2 text-end text-muted-foreground tabular-nums">
                        {r.lastCostPaisa === null ? "—" : formatPKR(r.lastCostPaisa)}
                      </td>
                      <td className="px-4 py-2 text-end tabular-nums">
                        {formatPKR(r.salePricePaisa)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function Stat({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <Card className={cn("p-4", emphasis && "border-amber-400")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          emphasis && "text-amber-700 dark:text-amber-300",
        )}
      >
        {value}
      </p>
    </Card>
  );
}
