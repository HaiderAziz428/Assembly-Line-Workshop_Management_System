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
        Restock
      </Button>
      <Button type="button" variant="outline" onClick={() => setMode("adjust")}>
        <Scale className="size-4" aria-hidden />
        Adjust after a count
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
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    formData.set("itemId", itemId);
    startTransition(async () => {
      const result = await restockItem(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Stock booked in");
      onDone();
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-28">
          <Label htmlFor="qty">Quantity ({UNIT_LABEL[unit]})</Label>
          <Input
            id="qty"
            name="qty"
            inputMode="decimal"
            required
            autoFocus
            className="mt-1 h-11 text-right tabular-nums"
          />
        </div>
        <div className="w-32">
          <Label htmlFor="unitCost">Unit cost (Rs)</Label>
          <Input
            id="unitCost"
            name="unitCost"
            inputMode="decimal"
            required
            className="mt-1 h-11 text-right tabular-nums"
            defaultValue={lastCostPaisa ? lastCostPaisa / 100 : ""}
          />
        </div>
        <div className="min-w-[10rem] flex-1">
          <Label htmlFor="vendor">Vendor</Label>
          <Input id="vendor" name="vendor" className="mt-1 h-11" placeholder="Which shop" />
        </div>
        <div className="w-44">
          <Label htmlFor="receivedAt">Date</Label>
          <Input id="receivedAt" name="receivedAt" type="date" className="mt-1 h-11" />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        This writes a purchase into the ledger and becomes the new last cost.
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Booking in…" : "Book in"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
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
        setError(result.error);
        return;
      }
      toast.success("Count adjusted");
      onDone();
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32">
          <Label htmlFor="newQty">Counted ({UNIT_LABEL[unit]})</Label>
          <Input
            id="newQty"
            name="newQty"
            inputMode="decimal"
            required
            autoFocus
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="mt-1 h-11 text-right tabular-nums"
          />
        </div>
        <div className="min-w-[12rem] flex-1">
          <Label htmlFor="note">Why (required)</Label>
          <Input
            id="note"
            name="note"
            required
            className="mt-1 h-11"
            placeholder="Physical count on 28 Aug"
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        System says {qtyOnHand}. This writes an adjustment of{" "}
        <span className="font-medium tabular-nums">
          {Number.isFinite(delta) ? (delta > 0 ? `+${delta}` : delta) : "—"}
        </span>{" "}
        into the ledger, so the change is explainable later.
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Adjusting…" : "Adjust"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function StockValueHint({ paisa }: { paisa: number }) {
  return <span className="tabular-nums">{formatPKR(paisa)}</span>;
}
