"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Card } from "@/components/ui/card";
import { BASIS_HELP, BASIS_LABEL, type RevenueBasis } from "@/lib/reports/labels";
import type { PeriodKey } from "@/lib/periods";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "last_week", label: "Last week" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "year", label: "This year" },
];

function withParam(
  pathname: string,
  params: URLSearchParams,
  key: string,
  value: string,
) {
  const next = new URLSearchParams(params);
  next.set(key, value);
  return `${pathname}?${next.toString()}`;
}

export function PeriodPicker({ active }: { active: PeriodKey }) {
  const t = useT();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <div className="flex flex-wrap gap-2 overflow-x-auto">
      {PERIODS.map((p) => (
        <Link
          key={p.key}
          href={withParam(pathname, params, "period", p.key)}
          aria-current={active === p.key ? "page" : undefined}
          className={cn(
            "min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
            active === p.key
              ? "border-foreground bg-foreground text-background"
              : "border-border text-muted-foreground",
          )}
        >
          {t(p.label)}
        </Link>
      ))}
    </div>
  );
}

/**
 * Collected and Invoiced are different numbers and the screen must always
 * say which one it is showing. Collected is the default because that is what
 * pays the rent.
 */
export function BasisToggle({ active }: { active: RevenueBasis }) {
  const t = useT();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <div>
      <div className="inline-flex rounded-lg border border-border p-0.5">
        {(["collected", "invoiced"] as const).map((b) => (
          <Link
            key={b}
            href={withParam(pathname, params, "basis", b)}
            aria-current={active === b ? "page" : undefined}
            className={cn(
              "min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              active === b
                ? "bg-foreground text-background"
                : "text-muted-foreground",
            )}
          >
            {t(BASIS_LABEL[b])}
          </Link>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{t(BASIS_HELP[active])}</p>
    </div>
  );
}

/** A plain bar chart. No library for six bars. */
export function DayBars({
  rows,
  basis,
}: {
  rows: { day: string; label: string; paisa: number }[];
  basis: RevenueBasis;
}) {
  const t = useT();
  const max = Math.max(1, ...rows.map((r) => r.paisa));

  return (
    <Card className="p-4">
      <p className="mb-3 text-xs text-muted-foreground">
        {t("{0} by day", t(BASIS_LABEL[basis]))}
      </p>
      <div className="flex h-40 items-end gap-1 overflow-x-auto">
        {rows.map((r) => (
          <div
            key={r.day}
            className="flex min-w-4 flex-1 flex-col items-center justify-end gap-1"
            title={`${t(r.label)}: ${(r.paisa / 100).toLocaleString("en-PK")}`}
          >
            <div
              className={cn(
                "w-full rounded-t bg-primary",
                r.paisa === 0 && "bg-muted",
              )}
              style={{ height: `${Math.max(2, (r.paisa / max) * 100)}%` }}
            />
            <span className="w-full truncate text-center text-[9px] text-muted-foreground">
              {t(r.label)}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
