import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";

import { ExpenseForm } from "@/components/domain/expense-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { defaultSpentOn } from "@/lib/actions/expenses";
import { getSettings } from "@/lib/settings-db";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Record expense") };
}

export default async function NewExpensePage() {
  const t = await getT();
  await requireAdminPage();
  const [today, settings] = await Promise.all([defaultSpentOn(), getSettings()]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("Record expense")}
        description={t("Rent, salary, utilities — anything the workshop spends that is not a part.")}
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
