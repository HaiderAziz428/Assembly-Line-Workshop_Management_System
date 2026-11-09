"use client";

import { Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateExpenseCategories } from "@/lib/actions/settings";
import type { ExpenseCategoryOption } from "@/lib/settings";
import { useT } from "@/lib/i18n/client";

type Row = ExpenseCategoryOption & { key: string };

/**
 * The expense category list.
 *
 * Curated, never free text per expense: a box the user types into every
 * time produces "Rent", "rent" and "RENT " inside a month and the report
 * stops meaning anything. Editing the list here keeps one spelling.
 *
 * A row carries a hidden slug. Renaming a category keeps its slug, so the
 * year of expenses already filed under it stay attached rather than
 * quietly falling out of the report.
 */
export function ExpenseCategoriesForm({
  categories,
}: {
  categories: ExpenseCategoryOption[];
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>(() =>
    categories.map((c) => ({ ...c, key: c.slug })),
  );
  const [error, setError] = useState<string | null>(null);

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await updateExpenseCategories(formData);
      if (!result.ok) {
        setError(t(result.error));
        toast.error(t(result.error));
        return;
      }
      setError(null);
      toast.success(t("Categories saved"));
    });
  }

  function addRow() {
    setRows((current) => [
      ...current,
      { slug: "", label: "", key: `new-${Date.now()}` },
    ]);
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <ul className="space-y-2">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-center gap-2">
            <input type="hidden" name="categorySlug" value={row.slug} />
            <Label htmlFor={`category-${row.key}`} className="sr-only">
              {t("Category {0}", index + 1)}
            </Label>
            <Input
              id={`category-${row.key}`}
              name="categoryLabel"
              className="h-11"
              maxLength={40}
              value={row.label}
              placeholder={t("Category name")}
              onChange={(e) =>
                setRows((current) =>
                  current.map((r) =>
                    r.key === row.key ? { ...r, label: e.target.value } : r,
                  ),
                )
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0"
              // A category cannot be un-removed and the expenses filed under
              // it stay in the database either way, so no confirm dialog —
              // but the last one has to stay or the form has nothing to pick.
              disabled={rows.length === 1}
              onClick={() =>
                setRows((current) => current.filter((r) => r.key !== row.key))
              }
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">{t("Remove {0}", t(row.label) || t("category"))}</span>
            </Button>
          </li>
        ))}
      </ul>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {t("Removing a category leaves past expenses untouched — the report still names them. Parts bought for a job never belong here; they are costed on the job card.")}
      </p>

      <div className="flex gap-3">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? t("Saving…") : t("Save categories")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11"
          onClick={addRow}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("Add category")}
        </Button>
      </div>
    </form>
  );
}
