import { Card, CardContent } from "@/components/ui/card";

/**
 * A navigation slot whose screen belongs to a later phase. Deliberately plain:
 * per-screen design belongs to the phase that owns the screen.
 */
export function PhasePlaceholder({ phase }: { phase: string }) {
  return (
    <Card>
      <CardContent className="py-10 text-center text-sm text-muted-foreground">
        This screen arrives in {phase}.
      </CardContent>
    </Card>
  );
}
