"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createExpense, updateExpense } from "@/lib/actions/expenses";
import type { Expense } from "@/lib/db/schema";
import type { ExpenseCategoryOption } from "@/lib/settings";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

export function ExpenseForm({
  expense,
  defaultSpentOn,
  categories,
}: {
  expense?: Expense;
  defaultSpentOn: string;
  /** From Settings, so a category the workshop added is offered here. */
  categories: ExpenseCategoryOption[];
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const editing = Boolean(expense);

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = editing
        ? await updateExpense(formData)
        : await createExpense(formData);

      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      toast.success(editing ? t("Expense updated") : t("Expense recorded"));
      router.push("/expenses");
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      {expense ? <input type="hidden" name="id" value={expense.id} /> : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="category">
            {rich(t("Category {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <select
            id="category"
            name="category"
            required
            defaultValue={expense?.category ?? categories[0]?.slug}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {t(c.label)}
              </option>
            ))}
          </select>
          {/* A curated list rather than a free-text box: typed by hand it
              becomes "Rent", "rent" and "RENT " within a month and the
              report stops meaning anything. Edit the list in Settings. */}
          <p className="text-xs text-muted-foreground">
            {t("Parts bought for a job are not expenses — they are already costed on the job card.")}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="spentOn">
            {rich(t("Date {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="spentOn"
            name="spentOn"
            type="date"
            required
            defaultValue={expense?.spentOn ?? defaultSpentOn}
            className="h-11"
            aria-invalid={Boolean(fieldErrors.spentOn) || undefined}
          />
          <p className="text-xs text-muted-foreground">
            {t("The date it applies to. Change it to enter an older receipt.")}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">
          {rich(t("Description {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
        </Label>
        <Input
          id="description"
          name="description"
          required
          autoFocus={!editing}
          className="h-11"
          placeholder={t("Electricity bill for August")}
          defaultValue={expense?.description ?? ""}
          aria-invalid={Boolean(fieldErrors.description) || undefined}
        />
        {fieldErrors.description ? (
          <p role="alert" className="text-sm text-destructive">
            {t(fieldErrors.description)}
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="amount">
            {rich(t("Amount (Rs) {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
            className="h-11 text-end tabular-nums"
            defaultValue={expense ? expense.amountPaisa / 100 : ""}
            aria-invalid={Boolean(fieldErrors.amountPaisa) || undefined}
          />
          {fieldErrors.amountPaisa ? (
            <p role="alert" className="text-sm text-destructive">
              {t(fieldErrors.amountPaisa)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="vendor">{t("Paid to")}</Label>
          <Input
            id="vendor"
            name="vendor"
            className="h-11"
            defaultValue={expense?.vendor ?? ""}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="note">{t("Note")}</Label>
        <Textarea id="note" name="note" rows={2} defaultValue={expense?.note ?? ""} />
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? t("Saving…") : editing ? t("Save changes") : t("Record expense")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11"
          onClick={() => router.back()}
        >
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
