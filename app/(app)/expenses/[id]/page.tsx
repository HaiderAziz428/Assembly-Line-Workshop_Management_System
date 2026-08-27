import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DeleteExpenseButton } from "@/components/domain/delete-expense-button";
import { ExpenseForm } from "@/components/domain/expense-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { defaultSpentOn, getExpense } from "@/lib/actions/expenses";
import { getSettings } from "@/lib/settings-db";

export const metadata: Metadata = { title: "Edit expense" };

export default async function EditExpensePage({
  params,
}: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const [expense, today, settings] = await Promise.all([
    getExpense(id),
    defaultSpentOn(),
    getSettings(),
  ]);
  if (!expense) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit expense" description={expense.description} />
      <Card>
        <CardContent>
          <ExpenseForm
            expense={expense}
            defaultSpentOn={today}
            categories={settings.expenseCategories}
          />
        </CardContent>
      </Card>

      <div className="mt-8 border-t border-border pt-6">
        <DeleteExpenseButton id={expense.id} description={expense.description} />
      </div>
    </div>
  );
}
