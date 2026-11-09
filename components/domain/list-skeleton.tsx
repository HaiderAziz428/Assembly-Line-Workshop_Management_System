import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getT } from "@/lib/i18n/server";

/**
 * The shape of a list, before the list arrives.
 *
 * Rows the same height as the real ones so the page does not jump when the
 * data lands — a layout that shifts under a thumb on a phone is how the
 * wrong job card gets opened.
 */
export async function ListSkeleton({
  rows = 6,
  header = true,
}: {
  rows?: number;
  header?: boolean;
}) {
  const t = await getT();
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t("Loading…")}</span>

      {header ? (
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
      ) : null}

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="flex min-h-14 items-center gap-4 px-4 py-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** For screens built from stacked cards rather than a list — the dashboard. */
export async function CardsSkeleton({ cards = 3 }: { cards?: number }) {
  const t = await getT();
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t("Loading…")}</span>
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      {Array.from({ length: cards }, (_, i) => (
        <Card key={i} className="p-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-3 h-8 w-40" />
        </Card>
      ))}
    </div>
  );
}
