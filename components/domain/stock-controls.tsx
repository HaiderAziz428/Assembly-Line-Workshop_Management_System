"use client";

import { PackagePlus, Scale } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adjustStock, restockItem } from "@/lib/actions/stock";
import { formatPKR } from "@/lib/money";
import { UNIT_LABEL } from "@/lib/stock";
import type { StockUnit } from "@/lib/db/schema";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

type Mode = "none" | "restock" | "adjust";

export function StockControls({
  itemId,
  unit,
  qtyOnHand,
  lastCostPaisa,
}: {
  itemId: string;
  unit: StockUnit;
  qtyOnHand: number;
  lastCostPaisa: number | null;
}) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("none");

  if (mode === "restock") {
    return <Restock itemId={itemId} unit={unit} lastCostPaisa={lastCostPaisa} onDone={() => setMode("none")} />;
  }
  if (mode === "adjust") {
    return <Adjust itemId={itemId} unit={unit} qtyOnHand={qtyOnHand} onDone={() => setMode("none")} />;
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={() => setMode("restock")}>
        <PackagePlus className="size-4" aria-hidden />
        {t("Restock")}
      </Button>
      <Button type="button" variant="outline" onClick={() => setMode("adjust")}>
        <Scale className="size-4" aria-hidden />
        {t("Adjust after a count")}
      </Button>
    </div>
  );
}

/** One form, four fields. Deliberately not a purchase order system. */
function Restock({
  itemId,
  unit,
  lastCostPaisa,
  onDone,
}: {
  itemId: string;
  unit: StockUnit;
  lastCostPaisa: number | null;
  onDone: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    formData.set("itemId", itemId);
    startTransition(async () => {
      const result = await restockItem(formData);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      toast.success(t("Stock booked in"));
      onDone();
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-28">
          <Label htmlFor="qty">{t("Quantity ({0})", t(UNIT_LABEL[unit]))}</Label>
          <Input
            id="qty"
            name="qty"
            inputMode="decimal"
            required
            autoFocus
            className="mt-1 h-11 text-end tabular-nums"
          />
        </div>
        <div className="w-32">
          <Label htmlFor="unitCost">{t("Unit cost (Rs)")}</Label>
          <Input
            id="unitCost"
            name="unitCost"
            inputMode="decimal"
            required
            className="mt-1 h-11 text-end tabular-nums"
            defaultValue={lastCostPaisa ? lastCostPaisa / 100 : ""}
          />
        </div>
        <div className="min-w-[10rem] flex-1">
          <Label htmlFor="vendor">{t("Vendor")}</Label>
          <Input id="vendor" name="vendor" className="mt-1 h-11" placeholder={t("Which shop")} />
        </div>
        <div className="w-44">
          <Label htmlFor="receivedAt">{t("Date")}</Label>
          <Input id="receivedAt" name="receivedAt" type="date" className="mt-1 h-11" />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("This writes a purchase into the ledger and becomes the new last cost.")}
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? t("Booking in…") : t("Book in")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

/** A physical count that disagrees with the system. */
function Adjust({
  itemId,
  unit,
  qtyOnHand,
  onDone,
}: {
  itemId: string;
  unit: StockUnit;
  qtyOnHand: number;
  onDone: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [newQty, setNewQty] = useState(String(qtyOnHand));

  const delta = Number(newQty) - qtyOnHand;

  function submit(formData: FormData) {
    setError(null);
    formData.set("itemId", itemId);
    startTransition(async () => {
      const result = await adjustStock(formData);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      toast.success(t("Count adjusted"));
      onDone();
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32">
          <Label htmlFor="newQty">{t("Counted ({0})", t(UNIT_LABEL[unit]))}</Label>
          <Input
            id="newQty"
            name="newQty"
            inputMode="decimal"
            required
            autoFocus
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="mt-1 h-11 text-end tabular-nums"
          />
        </div>
        <div className="min-w-[12rem] flex-1">
          <Label htmlFor="note">{t("Why (required)")}</Label>
          <Input
            id="note"
            name="note"
            required
            className="mt-1 h-11"
            placeholder={t("Physical count on 28 Aug")}
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {rich(t("System says {0}. This writes an adjustment of {1} into the ledger, so the change is explainable later."), qtyOnHand, <span className="font-medium tabular-nums">
          {Number.isFinite(delta) ? (delta > 0 ? `+${delta}` : delta) : "—"}
        </span>)}
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? t("Adjusting…") : t("Adjust")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

export function StockValueHint({ paisa }: { paisa: number }) {
  return <span className="tabular-nums">{formatPKR(paisa)}</span>;
}
