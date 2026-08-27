"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type OwnershipEntry = {
  id: string;
  fromDate: string;
  toDate: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string;
};

/**
 * Collapsed by default — it matters when it matters, and the rest of the time
 * it is noise above the service history.
 */
export function OwnershipHistory({
  entries,
  currentOwnerId,
}: {
  entries: OwnershipEntry[];
  currentOwnerId: string;
}) {
  const [open, setOpen] = useState(false);

  if (entries.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        No ownership history recorded.
      </Card>
    );
  }

  const previousCount = entries.filter((e) => e.toDate !== null).length;

  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-muted"
      >
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
        <span className="flex-1">
          {previousCount === 0
            ? "One owner since it entered the system"
            : `${previousCount} previous ${previousCount === 1 ? "owner" : "owners"}`}
        </span>
      </button>

      {open ? (
        <ol className="divide-y divide-border border-t border-border">
          {entries.map((e) => {
            const current = e.toDate === null;
            return (
              <li key={e.id} className="flex flex-wrap gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/customers/${e.customerId}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {e.customerName}
                  </Link>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {formatPhone(e.customerPhone)}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {e.fromDate} → {e.toDate ?? "now"}
                  {current && e.customerId === currentOwnerId ? (
                    <span className="ml-2 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-foreground">
                      Current
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </Card>
  );
}
