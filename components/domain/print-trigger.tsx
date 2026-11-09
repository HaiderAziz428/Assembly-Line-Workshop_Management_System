"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

/**
 * Printing is not triggered automatically — the sheet opens in a new tab and
 * the counter often wants to read it before spending paper on it.
 */
export function PrintTrigger() {
  const t = useT();
  return (
    <div className="no-print mb-4 flex justify-end">
      <Button type="button" size="lg" className="h-11" onClick={() => window.print()}>
        <Printer className="size-4" aria-hidden />
        {t("Print")}
      </Button>
    </div>
  );
}
