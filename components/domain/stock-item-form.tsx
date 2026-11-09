"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createStockItem, updateStockItem } from "@/lib/actions/stock";
import {
  STOCK_CATEGORIES,
  STOCK_UNITS,
  type StockCategory,
  type StockUnit,
} from "@/lib/db/schema";
import { CATEGORY_LABEL, UNIT_LABEL } from "@/lib/stock";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

/**
 * Only the fields the form actually edits. Quantity is not among them: it
 * moves through the ledger, never through this form.
 */
export type StockItemFormValues = {
  id: string;
  name: string;
  category: StockCategory | null;
  unit: StockUnit;
  reorderLevel: number | string;
  salePricePaisa: number;
  notes: string | null;
};

export function StockItemForm({ item }: { item?: StockItemFormValues }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const editing = Boolean(item);

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = editing
        ? await updateStockItem(formData)
        : await createStockItem(formData);

      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      toast.success(editing ? t("Item updated") : t("Item added"));
      router.push(`/stock/${result.data.id}`);
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      {item ? <input type="hidden" name="id" value={item.id} /> : null}

      <div className="space-y-2">
        <Label htmlFor="name">
          {rich(t("Name {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
        </Label>
        <Input
          id="name"
          name="name"
          required
          autoFocus={!editing}
          className="h-11"
          placeholder={t("Toyota genuine oil filter 90915-YZZE1")}
          defaultValue={item?.name ?? ""}
          aria-invalid={Boolean(fieldErrors.name) || undefined}
        />
        {fieldErrors.name ? (
          <p role="alert" className="text-sm text-destructive">
            {t(fieldErrors.name)}
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="category">{t("Category")}</Label>
          <select
            id="category"
            name="category"
            defaultValue={item?.category ?? ""}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">{t("Not set")}</option>
            {STOCK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(CATEGORY_LABEL[c])}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="unit">{t("Unit")}</Label>
          <select
            id="unit"
            name="unit"
            defaultValue={item?.unit ?? "pc"}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {STOCK_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(UNIT_LABEL[u])}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="reorderLevel">{t("Reorder level")}</Label>
          <Input
            id="reorderLevel"
            name="reorderLevel"
            inputMode="decimal"
            className="h-11 text-end tabular-nums"
            defaultValue={item ? Number(item.reorderLevel) : "0"}
          />
          <p className="text-xs text-muted-foreground">
            {t("At or below this, the item appears in alerts.")}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="salePrice">
            {rich(t("Sale price (Rs) {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="salePrice"
            name="salePrice"
            inputMode="decimal"
            required
            className="h-11 text-end tabular-nums"
            defaultValue={item ? item.salePricePaisa / 100 : ""}
            aria-invalid={Boolean(fieldErrors.salePricePaisa) || undefined}
          />
          <p className="text-xs text-muted-foreground">
            {t("What a job card charges by default. Cost comes from restocking.")}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">{t("Notes")}</Label>
        <Textarea id="notes" name="notes" rows={2} defaultValue={item?.notes ?? ""} />
      </div>

      {/* Quantity is deliberately absent: it only ever moves through the
          ledger, via a restock or an adjustment. */}
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        {rich(t("Quantity is not set here. Use {0} to book parts in, or {1} after a physical count — both leave a record of why the number changed."), <strong>{t("Restock")}</strong>, <strong>{t("Adjust")}</strong>)}
      </p>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? t("Saving…") : editing ? t("Save changes") : t("Add item")}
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
