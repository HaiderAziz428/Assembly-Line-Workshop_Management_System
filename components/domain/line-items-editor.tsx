"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addJobItem,
  deleteJobItem,
  suggestItemDescriptions,
  suggestVendors,
  updateJobItem,
} from "@/lib/actions/jobs";
import { searchStock, type StockRow } from "@/lib/actions/stock";
import type { ItemKind, JobItem, PartSource } from "@/lib/db/schema";
import { lineTotalPaisa } from "@/lib/jobs";
import { roundQty, shortfallWarning, UNIT_LABEL } from "@/lib/stock";
import { formatPKR, toPaisa } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

type Draft = {
  kind: ItemKind;
  description: string;
  partSource: PartSource | "";
  vendor: string;
  qty: string;
  unitPrice: string;
  discount: string;
  cost: string;
  /** Set only when the part came off the shelf. */
  stockItemId: string;
  stockName: string;
  stockOnHand: number | null;
  stockUnit: string;
};

const blank = (kind: ItemKind): Draft => ({
  kind,
  description: "",
  partSource: kind === "part" ? "market" : "",
  vendor: "",
  qty: "1",
  unitPrice: "",
  discount: "",
  cost: "",
  stockItemId: "",
  stockName: "",
  stockOnHand: null,
  stockUnit: "pc",
});

/**
 * Adding six items should not mean six dialogs. There is one always-open
 * entry row: type, Tab across, Enter saves and puts the cursor back in
 * Description ready for the next line.
 */
export function LineItemsEditor({
  jobCardId,
  items,
  readOnly,
  canSeeCosts,
}: {
  jobCardId: string;
  items: JobItem[];
  readOnly?: boolean;
  canSeeCosts: boolean;
}) {
  const t = useT();
  const [editingId, setEditingId] = useState<string | null>(null);

  const subtotal = items.reduce(
    (sum, i) => sum + Math.round(Number(i.qty) * i.unitPricePaisa),
    0,
  );
  const discount = items.reduce((sum, i) => sum + i.discountPaisa, 0);
  const total = items.reduce((sum, i) => sum + i.lineTotalPaisa, 0);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border text-start text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">{t("Description")}</th>
              <th className="w-20 px-3 py-2 text-end font-medium">{t("Qty")}</th>
              <th className="w-28 px-3 py-2 text-end font-medium">{t("Rate")}</th>
              <th className="w-24 px-3 py-2 text-end font-medium">{t("Discount")}</th>
              <th className="w-28 px-3 py-2 text-end font-medium">{t("Total")}</th>
              <th className="w-20 px-3 py-2" />
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-sm text-muted-foreground"
                >
                  {t("No work recorded yet.")}
                </td>
              </tr>
            ) : (
              items.map((item) =>
                editingId === item.id ? (
                  <EntryRow
                    key={item.id}
                    jobCardId={jobCardId}
                    existing={item}
                    canSeeCosts={canSeeCosts}
                    onDone={() => setEditingId(null)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <ReadRow
                    key={item.id}
                    item={item}
                    jobCardId={jobCardId}
                    readOnly={readOnly}
                    onEdit={() => setEditingId(item.id)}
                  />
                ),
              )
            )}
          </tbody>

          {items.length > 0 ? (
            <tfoot className="border-t border-border">
              <tr>
                <td colSpan={4} className="px-3 py-1.5 text-end text-muted-foreground">
                  {t("Subtotal")}
                </td>
                <td className="px-3 py-1.5 text-end tabular-nums">
                  {formatPKR(subtotal)}
                </td>
                <td />
              </tr>
              {discount > 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-1.5 text-end text-muted-foreground">
                    {t("Discount")}
                  </td>
                  <td className="px-3 py-1.5 text-end tabular-nums">
                    −{formatPKR(discount)}
                  </td>
                  <td />
                </tr>
              ) : null}
              <tr className="border-t border-border">
                <td colSpan={4} className="px-3 py-2 text-end font-medium">
                  {t("Total")}
                </td>
                <td className="px-3 py-2 text-end text-base font-semibold tabular-nums">
                  {formatPKR(total)}
                </td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {!readOnly ? (
        <AddRows jobCardId={jobCardId} canSeeCosts={canSeeCosts} />
      ) : null}
    </div>
  );
}

function ReadRow({
  item,
  jobCardId,
  readOnly,
  onEdit,
}: {
  item: JobItem;
  jobCardId: string;
  readOnly?: boolean;
  onEdit: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteJobItem(item.id, jobCardId);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      router.refresh();
    });
  }

  return (
    <tr className={cn(pending && "opacity-50")}>
      <td className="px-3 py-2">
        <span className="flex flex-wrap items-center gap-2">
          <span>{item.description}</span>
          {item.kind === "part" && item.partSource ? (
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
                item.partSource === "stock"
                  ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
              )}
            >
              {item.partSource}
            </span>
          ) : null}
          {item.vendor ? (
            <span className="text-xs text-muted-foreground">{item.vendor}</span>
          ) : null}
        </span>
      </td>
      <td className="px-3 py-2 text-end tabular-nums">{Number(item.qty)}</td>
      <td className="px-3 py-2 text-end tabular-nums">
        {formatPKR(item.unitPricePaisa)}
      </td>
      <td className="px-3 py-2 text-end tabular-nums text-muted-foreground">
        {item.discountPaisa > 0 ? `−${formatPKR(item.discountPaisa)}` : "—"}
      </td>
      <td className="px-3 py-2 text-end font-medium tabular-nums">
        {formatPKR(item.lineTotalPaisa)}
      </td>
      <td className="px-3 py-2">
        {!readOnly ? (
          <span className="flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("Edit {0}", item.description)}
              onClick={onEdit}
            >
              <Pencil className="size-3.5" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("Remove {0}", item.description)}
              onClick={remove}
              disabled={pending}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </span>
        ) : null}
      </td>
    </tr>
  );
}

/** The two always-available entry rows, one per kind. */
function AddRows({
  jobCardId,
  canSeeCosts,
}: {
  jobCardId: string;
  canSeeCosts: boolean;
}) {
  const t = useT();
  const [adding, setAdding] = useState<ItemKind | null>(null);

  if (!adding) {
    return (
      <div className="flex flex-wrap gap-2 border-t border-border p-3">
        <Button type="button" variant="outline" onClick={() => setAdding("labour")}>
          <Plus className="size-4" aria-hidden />
          {t("Add labour")}
        </Button>
        <Button type="button" variant="outline" onClick={() => setAdding("part")}>
          <Plus className="size-4" aria-hidden />
          {t("Add part")}
        </Button>
      </div>
    );
  }

  return (
    <div className="border-t border-border">
      <table className="w-full min-w-[640px] text-sm">
        <tbody>
          <EntryRow
            jobCardId={jobCardId}
            kind={adding}
            canSeeCosts={canSeeCosts}
            onDone={() => setAdding(adding)}
            onCancel={() => setAdding(null)}
          />
        </tbody>
      </table>
    </div>
  );
}

function EntryRow({
  jobCardId,
  kind,
  existing,
  canSeeCosts,
  onDone,
  onCancel,
}: {
  jobCardId: string;
  kind?: ItemKind;
  existing?: JobItem;
  canSeeCosts: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const descRef = useRef<HTMLInputElement>(null);
  const descListId = useId();
  const vendorListId = useId();

  const initialKind = existing?.kind ?? kind ?? "labour";
  const [draft, setDraft] = useState<Draft>(
    existing
      ? {
          kind: existing.kind,
          description: existing.description,
          partSource: existing.partSource ?? "",
          vendor: existing.vendor ?? "",
          qty: String(Number(existing.qty)),
          unitPrice: String(existing.unitPricePaisa / 100),
          discount: existing.discountPaisa ? String(existing.discountPaisa / 100) : "",
          cost: existing.costPaisa ? String(existing.costPaisa / 100) : "",
          stockItemId: existing.stockItemId ?? "",
          stockName: existing.stockItemId ? existing.description : "",
          stockOnHand: null,
          stockUnit: "pc",
        }
      : blank(initialKind),
  );

  const [descSuggestions, setDescSuggestions] = useState<string[]>([]);
  const [vendorSuggestions, setVendorSuggestions] = useState<string[]>([]);

  useEffect(() => {
    descRef.current?.focus();
  }, []);

  // Autocomplete from what has actually been typed before — the same twenty
  // labour descriptions recur constantly.
  useEffect(() => {
    const q = draft.description.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      void suggestItemDescriptions(draft.kind, q).then(setDescSuggestions);
    }, 250);
    return () => clearTimeout(timer);
  }, [draft.description, draft.kind]);

  useEffect(() => {
    const q = draft.vendor.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      void suggestVendors(q).then(setVendorSuggestions);
    }, 250);
    return () => clearTimeout(timer);
  }, [draft.vendor]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const previewTotal = (() => {
    const qty = Number(draft.qty);
    if (!Number.isFinite(qty) || draft.unitPrice.trim() === "") return null;
    try {
      return lineTotalPaisa({
        qty,
        unitPricePaisa: toPaisa(draft.unitPrice),
        discountPaisa: draft.discount.trim() ? toPaisa(draft.discount) : 0,
      });
    } catch {
      return null;
    }
  })();

  function save() {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("jobCardId", jobCardId);
      fd.set("kind", draft.kind);
      fd.set("description", draft.description);
      fd.set("qty", draft.qty);
      fd.set("unitPrice", draft.unitPrice);
      if (draft.discount.trim()) fd.set("discount", draft.discount);
      if (draft.cost.trim()) fd.set("cost", draft.cost);
      if (draft.kind === "part") {
        fd.set("partSource", draft.partSource);
        if (draft.vendor.trim()) fd.set("vendor", draft.vendor);
        // Only a shelf part carries an id; a market part must not.
        if (draft.partSource === "stock" && draft.stockItemId) {
          fd.set("stockItemId", draft.stockItemId);
        }
      }
      if (existing) fd.set("id", existing.id);

      const result = existing
        ? await updateJobItem(fd)
        : await addJobItem(fd);

      if (!result.ok) {
        setError(t(result.error));
        return;
      }

      router.refresh();
      if (existing) {
        onDone();
        return;
      }
      // Straight into the next line, cursor already in Description.
      setDraft(blank(draft.kind));
      setDescSuggestions([]);
      descRef.current?.focus();
      onDone();
    });
  }

  /** Enter saves from any field; Escape backs out. */
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  }

  const isPart = draft.kind === "part";

  // A warning, never a block.
  const shortfall =
    draft.partSource === "stock" &&
    draft.stockOnHand !== null &&
    shortfallWarning(draft.stockName, draft.stockOnHand, Number(draft.qty) || 0)
      ? t(
          "Only {0} of {1} on the shelf. Recording this takes it to {2} — the count needs reconciling.",
          draft.stockOnHand,
          draft.stockName || t("this item"),
          roundQty(draft.stockOnHand - (Number(draft.qty) || 0)),
        )
      : null;

  return (
    <tr className={cn("bg-muted/30", pending && "opacity-60")}>
      <td className="px-3 py-2" colSpan={6}>
        <div className="space-y-2" onKeyDown={onKeyDown}>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[12rem] flex-1">
              <label className="mb-1 block text-[11px] text-muted-foreground">
                {isPart ? t("Part") : t("Labour")}
              </label>
              <Input
                ref={descRef}
                value={draft.description}
                onChange={(e) => set({ description: e.target.value })}
                list={descListId}
                placeholder={isPart ? t("Oil filter") : t("Engine oil change")}
                className="h-10"
                autoComplete="off"
              />
              <datalist id={descListId}>
                {descSuggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="w-16">
              <label className="mb-1 block text-[11px] text-muted-foreground">
                {t("Qty")}
              </label>
              <Input
                value={draft.qty}
                onChange={(e) => set({ qty: e.target.value })}
                inputMode="decimal"
                className="h-10 text-end tabular-nums"
              />
            </div>

            <div className="w-28">
              <label className="mb-1 block text-[11px] text-muted-foreground">
                {t("Rate (Rs)")}
              </label>
              <Input
                value={draft.unitPrice}
                onChange={(e) => set({ unitPrice: e.target.value })}
                inputMode="decimal"
                className="h-10 text-end tabular-nums"
              />
            </div>

            <div className="w-24">
              <label className="mb-1 block text-[11px] text-muted-foreground">
                {t("Discount")}
              </label>
              <Input
                value={draft.discount}
                onChange={(e) => set({ discount: e.target.value })}
                inputMode="decimal"
                className="h-10 text-end tabular-nums"
              />
            </div>

            <div className="w-24 text-end">
              <span className="mb-1 block text-[11px] text-muted-foreground">
                {t("Total")}
              </span>
              <span className="block h-10 leading-10 font-medium tabular-nums">
                {previewTotal === null ? "—" : formatPKR(previewTotal)}
              </span>
            </div>
          </div>

          {isPart ? (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-muted-foreground">
                  {t("Source (required)")}
                </label>
                <div className="flex gap-1">
                  {(["stock", "market"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={draft.partSource === s}
                      onClick={() =>
                        set({
                          partSource: s,
                          // The two branches share nothing: switching clears
                          // whatever the other one had filled in.
                          stockItemId: "",
                          stockName: "",
                          stockOnHand: null,
                          vendor: "",
                        })
                      }
                      className={cn(
                        "h-10 rounded-lg border px-3 text-xs font-medium capitalize transition-colors",
                        draft.partSource === s
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {draft.partSource === "stock" ? (
                <StockPicker
                  canManageStock={canSeeCosts}
                  picked={
                    draft.stockItemId
                      ? {
                          id: draft.stockItemId,
                          name: draft.stockName,
                          onHand: draft.stockOnHand,
                          unit: draft.stockUnit,
                        }
                      : null
                  }
                  onPick={(row) =>
                    set({
                      stockItemId: row.id,
                      stockName: row.name,
                      stockOnHand: row.qtyOnHand,
                      stockUnit: row.unit,
                      description: row.name,
                      // Prefilled from the shelf, both still editable.
                      unitPrice: String(row.salePricePaisa / 100),
                      cost:
                        row.lastCostPaisa === null
                          ? ""
                          : String(row.lastCostPaisa / 100),
                    })
                  }
                  onClear={() =>
                    set({ stockItemId: "", stockName: "", stockOnHand: null })
                  }
                />
              ) : null}

              {/* Market parts: which shop, and what we paid. Cost matters in
                  Phase 4 but cannot be reconstructed later, so capture it now. */}
              {draft.partSource === "market" ? (
                <>
                  <div className="min-w-[9rem] flex-1">
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      {t("Vendor")}
                    </label>
                    <Input
                      value={draft.vendor}
                      onChange={(e) => set({ vendor: e.target.value })}
                      list={vendorListId}
                      placeholder={t("Which shop")}
                      className="h-10"
                      autoComplete="off"
                    />
                    <datalist id={vendorListId}>
                      {vendorSuggestions.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  </div>
                  <div className="w-28">
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      {t("Cost (Rs)")}
                    </label>
                    <Input
                      value={draft.cost}
                      onChange={(e) => set({ cost: e.target.value })}
                      inputMode="decimal"
                      className="h-10 text-end tabular-nums"
                      placeholder={
                        existing && !canSeeCosts ? t("Leave as is") : t("What we paid")
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {shortfall ? (
            <p
              role="status"
              className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            >
              {t("{0} It will still be recorded — the part is already in the mechanic’s hand.", t(shortfall))}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {t(error)}
            </p>
          ) : null}

          <div className="flex items-center gap-2">
            <Button type="button" onClick={save} disabled={pending}>
              {pending ? t("Saving…") : existing ? t("Save") : t("Add line")}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              <X className="size-4" aria-hidden />
              {t("Done")}
            </Button>
            <span className="text-xs text-muted-foreground">
              {t("Enter saves and starts the next line")}
            </span>
          </div>
        </div>
      </td>
    </tr>
  );
}

/**
 * Picks a part off the shelf. Selecting one prefills the charge from the
 * item's sale price and the cost from what it last cost — both stay
 * editable, because this job's price is not always the list price.
 */
function StockPicker({
  canManageStock,
  picked,
  onPick,
  onClear,
}: {
  canManageStock: boolean;
  picked: { id: string; name: string; onHand: number | null; unit: string } | null;
  onPick: (row: StockRow) => void;
  onClear: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<StockRow[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (picked) return;
    const timer = setTimeout(() => {
      startTransition(async () => setRows(await searchStock(query)));
    }, 200);
    return () => clearTimeout(timer);
  }, [query, picked]);

  if (picked) {
    return (
      <div className="min-w-[14rem] flex-1">
        <label className="mb-1 block text-[11px] text-muted-foreground">
          {t("From the shelf")}
        </label>
        <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-muted/40 px-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{picked.name}</span>
          {picked.onHand !== null ? (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {picked.onHand} {t(UNIT_LABEL[picked.unit as "pc"]) ?? picked.unit}
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t("Choose a different item")}
            onClick={onClear}
          >
            <X className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-[14rem] flex-1">
      <label
        htmlFor="stock-search"
        className="mb-1 block text-[11px] text-muted-foreground"
      >
        {t("Shelf item (required)")}
      </label>
      <Input
        id="stock-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Search the shelf…")}
        className="h-10"
        autoComplete="off"
      />
      {rows.length > 0 ? (
        <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-border bg-popover">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-start text-sm hover:bg-muted"
              >
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    r.qtyOnHand <= 0
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {r.qtyOnHand} {t(UNIT_LABEL[r.unit])}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : query.trim().length >= 2 && !pending ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Nothing on the shelf matches. Use Market instead{0}", canManageStock ? t(", or add it in Stock.") : ".")}
        </p>
      ) : null}
    </div>
  );
}
