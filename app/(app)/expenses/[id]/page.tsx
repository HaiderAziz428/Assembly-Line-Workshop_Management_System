import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DeleteExpenseButton } from "@/components/domain/delete-expense-button";
import { ExpenseForm } from "@/components/domain/expense-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { defaultSpentOn, getExpense } from "@/lib/actions/expenses";

export const metadata: Metadata = { title: "Edit expense" };

export default async function EditExpensePage({
  params,
}: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const [expense, today] = await Promise.all([getExpense(id), defaultSpentOn()]);
  if (!expense) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit expense" description={expense.description} />
      <Card>
        <CardContent>
          <ExpenseForm expense={expense} defaultSpentOn={today} />
        </CardContent>
      </Card>

      <div className="mt-8 border-t border-border pt-6">
        <DeleteExpenseButton id={expense.id} description={expense.description} />
      </div>
    </div>
  );
}
