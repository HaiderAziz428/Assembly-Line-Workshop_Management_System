import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { StockItemForm } from "@/components/domain/stock-item-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Add stock item" };

export default function NewStockItemPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Add stock item"
        description="Something you keep on the shelf, not something bought for one job."
      />
      <Card>
        <CardContent>
          <StockItemForm />
        </CardContent>
      </Card>
    </div>
  );
}
