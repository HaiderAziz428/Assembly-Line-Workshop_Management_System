"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPK } from "@/lib/dates";
import { formatPKR } from "@/lib/money";
import { formatPhone, formatReg, toWhatsAppNumber } from "@/lib/phone";
import {
  BUCKET_LABEL,
  type AgeingBucket,
  type AgeingRow,
} from "@/lib/reports/labels";
import { WORKSHOP_NAME, WORKSHOP_PHONE } from "@/lib/workshop";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

const BUCKET_TONE: Record<AgeingBucket, string> = {
  "0-7": "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  "8-30": "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "31-60": "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  "60+": "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

const ORDER: AgeingBucket[] = ["60+", "31-60", "8-30", "0-7"];

/**
 * A polite reminder, not a demand. The workshop has to keep these customers,
 * and the message goes out with the customer's own invoice link so they can
 * check it rather than take our word for the figure.
 */
function reminderText(row: AgeingRow, origin: string): string {
  const rs = (p: number) => `Rs ${Math.round(p / 100).toLocaleString("en-PK")}`;

  return [
    `Assalam o Alaikum ${row.customerName.split(" ")[0]},`,
    "",
    `This is a gentle reminder from ${WORKSHOP_NAME} Car Workshop about invoice ${row.invoiceNo} for ${formatReg(row.vehicleReg)}.`,
    "",
    `Total:   ${rs(row.totalPaisa)}`,
    ...(row.paidPaisa > 0 ? [`Paid:    ${rs(row.paidPaisa)}`] : []),
    `Balance: ${rs(row.balancePaisa)}`,
    "",
    `Invoice: ${origin}/api/invoice/${row.publicToken}`,
    "",
    `Thank you. ${WORKSHOP_PHONE}`,
  ].join("\n");
}

export function ReceivablesTable({ rows }: { rows: AgeingRow[] }) {
  const t = useT();
  const totals = ORDER.map((bucket) => {
    const inBucket = rows.filter((r) => r.bucket === bucket);
    return {
      bucket,
      count: inBucket.length,
      totalPaisa: inBucket.reduce((s, r) => s + r.balancePaisa, 0),
    };
  });

  const grandTotal = rows.reduce((s, r) => s + r.balancePaisa, 0);

  if (rows.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        {t("Nothing outstanding. Everything issued has been paid.")}
      </Card>
    );
  }

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {totals.map((total) => (
          <Card key={total.bucket} className="p-3">
            <p className="text-xs text-muted-foreground">
              {t(BUCKET_LABEL[total.bucket])}
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {formatPKR(total.totalPaisa)}
            </p>
            <p className="text-xs text-muted-foreground">
              {total.count} {total.count === 1 ? t("invoice") : t("invoices")}
            </p>
          </Card>
        ))}
      </div>

      <Card className="mb-4 px-4 py-3">
        <span className="text-xs text-muted-foreground">{t("Total outstanding")}</span>
        <span className="ms-3 text-2xl font-semibold tabular-nums">
          {formatPKR(grandTotal)}
        </span>
      </Card>

      <Card className="overflow-hidden p-0">
        {/* Oldest first — the oldest debt is the one that needs the call. */}
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            >
              <span
                className={cn(
                  "w-24 shrink-0 rounded px-2 py-0.5 text-center text-[11px] font-medium",
                  BUCKET_TONE[r.bucket],
                )}
              >
                {t("{0}d", r.daysOutstanding)}
              </span>

              <span className="min-w-0 flex-1">
                <Link
                  href={`/customers/${r.customerId}`}
                  className="block truncate font-medium underline-offset-4 hover:underline"
                >
                  {r.customerName}
                </Link>
                <span className="block truncate text-xs text-muted-foreground tabular-nums">
                  {formatPhone(r.customerPhone)} · {formatReg(r.vehicleReg)}
                </span>
              </span>

              <Link
                href={`/invoices/${r.id}`}
                className="w-32 shrink-0 font-mono text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                {r.invoiceNo}
                <span className="block tabular-nums">
                  {formatPK(r.issuedAt)}
                </span>
              </Link>

              <span className="w-28 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
                {rich(t("{0} total{1}"), formatPKR(r.totalPaisa), r.paidPaisa > 0 ? (
                  <span className="block">{t("{0} paid", formatPKR(r.paidPaisa))}</span>
                ) : null)}
              </span>

              <span className="w-28 shrink-0 text-end font-semibold tabular-nums">
                {formatPKR(r.balancePaisa)}
              </span>

              <Button
                size="sm"
                render={
                  <a
                    href={`https://wa.me/${toWhatsAppNumber(r.customerPhone)}?text=${encodeURIComponent(
                      reminderText(
                        r,
                        typeof window === "undefined" ? "" : window.location.origin,
                      ),
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
              >
                <MessageCircle className="size-4" aria-hidden />
                {t("Remind")}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
