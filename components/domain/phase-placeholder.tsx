import { Card, CardContent } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";

/**
 * A navigation slot whose screen belongs to a later phase. Deliberately plain:
 * per-screen design belongs to the phase that owns the screen.
 */
export async function PhasePlaceholder({ phase }: { phase: string }) {
  const t = await getT();
  return (
    <Card>
      <CardContent className="py-10 text-center text-sm text-muted-foreground">
        {t("This screen arrives in {0}.", phase)}</CardContent>
    </Card>
  );
}
