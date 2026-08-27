import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth-guard";
import { getLowStock } from "@/lib/actions/stock";
import { UNIT_LABEL } from "@/lib/stock";
import { cn } from "@/lib/utils";
import Link from "next/link";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * The empty shell. Real figures arrive with the phases that own them —
 * jobs in Phase 2, receivables in Phase 3, revenue in Phase 5.
 */
const SLOTS = [
  { title: "Cars in the workshop", phase: "Phase 2" },
  { title: "Ready for collection", phase: "Phase 2" },
  { title: "Outstanding balance", phase: "Phase 3" },
  { title: "Today's revenue", phase: "Phase 5" },
] as const;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const lowStock = await getLowStock(5);

  return (
    <>
      <PageHeader
        title={`Good day, ${user.name}`}
        description="Nothing is being tracked yet. The shop floor arrives in Phase 2."
      />

      {lowStock.length > 0 ? (
        <Card className="mb-4 border-amber-400">
          <CardHeader>
            <CardTitle className="text-sm font-medium">
              Low stock — check before the next market run
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {lowStock.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/stock/${s.id}`}
                    className="flex min-h-11 items-center gap-3 text-sm transition-colors hover:text-foreground"
                  >
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span
                      className={cn(
                        "shrink-0 font-medium tabular-nums",
                        s.qtyOnHand < 0
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {s.qtyOnHand} {UNIT_LABEL[s.unit]}
                    </span>
                    <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                      keep {s.reorderLevel}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              href="/stock/alerts"
              className="mt-3 inline-block text-xs underline underline-offset-4"
            >
              See all alerts
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SLOTS.map((slot) => (
          <Card key={slot.title}>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {slot.title}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">—</p>
              <p className="mt-1 text-xs text-muted-foreground">{slot.phase}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
