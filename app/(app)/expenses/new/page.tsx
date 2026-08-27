import type { Metadata } from "next";

import { ExpenseForm } from "@/components/domain/expense-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { defaultSpentOn } from "@/lib/actions/expenses";
import { getSettings } from "@/lib/settings-db";

export const metadata: Metadata = { title: "Record expense" };

export default async function NewExpensePage() {
  const [today, settings] = await Promise.all([defaultSpentOn(), getSettings()]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Record expense"
        description="Rent, salary, utilities — anything the workshop spends that is not a part."
      />
      <Card>
        <CardContent>
          <ExpenseForm
            defaultSpentOn={today}
            categories={settings.expenseCategories}
          />
        </CardContent>
      </Card>
    </div>
  );
}
