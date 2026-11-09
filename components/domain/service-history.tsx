"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import type { HistoryEntry } from "@/lib/actions/jobs";
import { formatPK } from "@/lib/dates";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/jobs";
import { formatPKR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * Everything ever done to this car, newest first.
 *
 * Each entry collapses to the one line the counter usually needs — when, how
 * far, what it cost — and expands to the actual work when they need more.
 */
export function ServiceHistory({
  entries,
  visitCount,
  totalSpendPaisa,
}: {
  entries: HistoryEntry[];
  visitCount: number;
  totalSpendPaisa: number | null;
}) {
  const t = useT();
  if (entries.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        {t("No job cards for this vehicle yet.")}
      </Card>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-6 rounded-xl border border-border bg-card px-4 py-3">
        <Stat label={t("Visits")} value={String(visitCount)} />
        {totalSpendPaisa !== null ? (
          <Stat label={t("Total spend")} value={formatPKR(totalSpendPaisa)} />
        ) : null}
        <Stat
          label={t("Last visit")}
          value={entries[0] ? formatPK(entries[0].receivedAt) : "—"}
        />
      </div>

      <ol className="space-y-2">
        {entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ol>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  const summary = entry.items
    .map((i) => i.description)
    .slice(0, 3)
    .join(", ");
  const more = entry.items.length - 3;

  return (
    <li className="overflow-hidden rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-muted"
      >
        <ChevronDown
          className={cn(
            "mt-1 size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-medium tabular-nums">
              {formatPK(entry.receivedAt)}
            </span>
            {entry.odometerKm ? (
              <span className="text-muted-foreground tabular-nums">
                {t("· {0} km", entry.odometerKm.toLocaleString())}
              </span>
            ) : null}
            <span className="font-mono text-xs text-muted-foreground">
              · {entry.jobNo}
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-medium",
                STATUS_TONE[entry.status],
              )}
            >
              {t(STATUS_LABEL[entry.status])}
            </span>
          </span>

          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
            {summary || entry.complaint}
            {more > 0 ? t(" +{0} more", more) : ""}
          </span>
        </span>

        {entry.totalPaisa !== null ? (
          <span className="shrink-0 text-sm font-medium tabular-nums">
            {formatPKR(entry.totalPaisa)}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="border-t border-border px-4 py-3 text-sm">
          <p className="text-xs text-muted-foreground">{t("Complaint")}</p>
          <p className="mt-0.5 whitespace-pre-line">{entry.complaint}</p>

          {entry.items.length > 0 ? (
            <ul className="mt-3 space-y-1">
              {entry.items.map((item, i) => (
                <li key={`${entry.id}-${i}`} className="flex gap-2">
                  <span className="text-muted-foreground">
                    {item.kind === "part" ? t("Part") : t("Labour")}
                  </span>
                  <span>{item.description}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <Link
            href={`/jobs/${entry.id}`}
            className="mt-3 inline-block font-medium underline underline-offset-4"
          >
            {t("Open {0}", entry.jobNo)}
          </Link>
        </div>
      ) : null}
    </li>
  );
}
