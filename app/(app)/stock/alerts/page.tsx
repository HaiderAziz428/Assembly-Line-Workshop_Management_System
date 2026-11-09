import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/domain/page-header";
import { Card } from "@/components/ui/card";
import { getLowStock } from "@/lib/actions/stock";
import { formatPKR } from "@/lib/money";
import { stockLevel, UNIT_LABEL } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Stock alerts") };
}

/** The list to check before going to the market. */
export default async function StockAlertsPage() {
  const t = await getT();
  await requireAdminPage();
  const rows = await getLowStock();

  return (
    <>
      <PageHeader
        title={t("Stock alerts")}
        description={t("At or below the reorder level. Check this before going to the market.")}
      />

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {t("Nothing needs reordering.")}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const level = stockLevel(r.qtyOnHand, r.reorderLevel);
              return (
                <li key={r.id}>
                  <Link
                    href={`/stock/${r.id}`}
                    className={cn(
                      "flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted",
                      level === "negative" && "bg-destructive/10",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {r.name}
                    </span>
                    <span
                      className={cn(
                        "w-28 text-end font-medium tabular-nums",
                        level === "negative"
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {r.qtyOnHand} {t(UNIT_LABEL[r.unit])}
                    </span>
                    <span className="w-24 text-end text-xs text-muted-foreground tabular-nums">
                      {t("keep {0}", r.reorderLevel)}
                    </span>
                    <span className="w-24 text-end text-sm text-muted-foreground tabular-nums">
                      {r.lastCostPaisa === null ? "—" : formatPKR(r.lastCostPaisa)}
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
