import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { formatPKR } from "@/lib/money";
import type { Margin } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

/**
 * Internal only. This must never appear on the PDF or the public invoice
 * link — a customer seeing what you paid for their oil filter is a bad
 * afternoon.
 *
 * "Gross margin" here means revenue minus parts cost. Labour carries no
 * cost, because the workshop does not track mechanic hours and inventing an
 * hourly rate would produce a confident wrong number. The panel says so
 * rather than leaving the reader to assume.
 */
export async function MarginPanel({ margin }: { margin: Margin }) {
  const t = await getT();
  const negative = margin.grossMarginPaisa < 0;

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">{t("Gross margin")}</p>
            <p
              className={cn(
                "text-2xl font-semibold tabular-nums",
                negative && "text-destructive",
              )}
            >
              {formatPKR(margin.grossMarginPaisa)}
              {margin.marginPercent !== null ? (
                <span className="ms-2 text-base font-normal text-muted-foreground">
                  {margin.marginPercent}%
                </span>
              ) : null}
            </p>
          </div>

          <dl className="flex gap-6 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{t("Revenue")}</dt>
              <dd className="tabular-nums">{formatPKR(margin.revenuePaisa)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("Parts cost")}</dt>
              <dd className="tabular-nums">{formatPKR(margin.partsCostPaisa)}</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-muted-foreground">
          {t("Revenue minus what the parts cost. Labour has no cost attached — mechanic hours are not tracked, so this is not net profit.")}
        </p>

        {margin.partsWithoutCost > 0 ? (
          <p className="flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {t("{0} {1} no cost recorded, so this margin reads higher than it is.", margin.partsWithoutCost, margin.partsWithoutCost === 1 ? t("part has") : t("parts have"))}
          </p>
        ) : null}

        <p className="text-[11px] text-muted-foreground">
          {t("Internal figure — it never appears on the invoice the customer sees.")}
        </p>
      </CardContent>
    </Card>
  );
}
