import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <Card className="mx-auto max-w-lg">
      <CardContent className="space-y-4 py-8 text-center">
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">{t("Customer not found")}</h1>
          <p className="text-sm text-muted-foreground">{t("That customer may have been deleted, or the link is out of date.")}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button render={<Link href="/customers" />}>{t("All customers")}</Button>
          <Button variant="outline" render={<Link href="/search" />}>
            {t("Search instead")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
