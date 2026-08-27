import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth-guard";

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

  return (
    <>
      <PageHeader
        title={`Good day, ${user.name}`}
        description="Nothing is being tracked yet. The shop floor arrives in Phase 2."
      />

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
