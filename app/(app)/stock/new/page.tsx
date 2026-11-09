import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { StockItemForm } from "@/components/domain/stock-item-form";
import { Card, CardContent } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Add stock item") };
}

export default async function NewStockItemPage() {
  const t = await getT();
  await requireAdminPage();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("Add stock item")}
        description={t("Something you keep on the shelf, not something bought for one job.")}
      />
      <Card>
        <CardContent>
          <StockItemForm />
        </CardContent>
      </Card>
    </div>
  );
}
