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

/** Desktop column widths, shared by the header, every row and the totals. */
const COLS =
  "md:grid md:grid-cols-[minmax(0,1fr)_4.5rem_7rem_6rem_7rem_5rem] md:items-center";

/**
 * Adding six items should not mean six dialogs. There is one always-open
 * entry row: type, Tab across, Enter saves and puts the cursor back in
 * Description ready for the next line.
 *
 * One DOM for both sizes. On a desk it reads as a table; under 768px each
 * line is a card — name, "2 × Rs 1,500", total — so a phone never scrolls
 * sideways, and the running total stays pinned above the tab bar while the
 * list scrolls. There is exactly one entry form mounted at a time, which is
 * why this is not two separate layouts toggled with CSS.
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
    // overflow-clip, not overflow-hidden: hidden makes this box a scroll
    // container and the pinned total below would stop sticking.
    <div className="overflow-clip rounded-xl border border-border bg-card text-sm">
      <div
        aria-hidden
        className={cn(
          "hidden border-b border-border text-xs text-muted-foreground",
          COLS,
        )}
      >
        <span className="px-3 py-2 font-medium">{t("Description")}</span>
        <span className="px-3 py-2 text-end font-medium">{t("Qty")}</span>
        <span className="px-3 py-2 text-end font-medium">{t("Rate")}</span>
        <span className="px-3 py-2 text-end font-medium">{t("Discount")}</span>
        <span className="px-3 py-2 text-end font-medium">{t("Total")}</span>
        <span />
      </div>

      {items.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">
          {t("No work recorded yet.")}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) =>
            editingId === item.id ? (
              <li key={item.id}>
                <EntryRow
                  jobCardId={jobCardId}
                  existing={item}
                  canSeeCosts={canSeeCosts}
                  onDone={() => setEditingId(null)}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <ReadRow
                key={item.id}
                item={item}
                jobCardId={jobCardId}
                readOnly={readOnly}
                onEdit={() => setEditingId(item.id)}
              />
            ),
          )}
        </ul>
      )}

      {items.length > 0 ? (
        <dl
          className={cn(
            "border-t border-border bg-card",
            // Pinned just above the phone tab bar (min-h-14) while the
            // list scrolls underneath; an ordinary footer on a desk.
            "sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 md:static",
          )}
        >
          <TotalLine label={t("Subtotal")} value={formatPKR(subtotal)} />
          {discount > 0 ? (
            <TotalLine label={t("Discount")} value={`−${formatPKR(discount)}`} />
          ) : null}
          <TotalLine label={t("Total")} value={formatPKR(total)} strong />
        </dl>
      ) : null}

      {!readOnly ? (
        <AddRows jobCardId={jobCardId} canSeeCosts={canSeeCosts} />
      ) : null}
    </div>
  );
}

function TotalLine({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        // The cells carry their own md:px-3, so the row drops its padding on
        // a desk or the figures sit left of the Total column above them.
        "flex items-baseline justify-between px-3 md:grid md:grid-cols-[minmax(0,1fr)_4.5rem_7rem_6rem_7rem_5rem] md:px-0",
        strong ? "border-t border-border py-2" : "py-1.5",
      )}
    >
      <dt
        className={cn(
          "md:col-span-4 md:px-3 md:text-end",
          strong ? "font-medium" : "text-muted-foreground",
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "text-end tabular-nums md:px-3",
          strong && "text-lg font-semibold md:text-base",
        )}
      >
        {value}
      </dd>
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
  // The bin asks first. On a phone the bin sits a thumb's width from the
  // pencil, and a line removed by accident is a charge nobody notices is
  // missing until the customer has paid.
  const [confirming, setConfirming] = useState(false);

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

  const qty = Number(item.qty);

  const actions = !readOnly ? (
    <span className="flex shrink-0 justify-end gap-1">
      {/* 40px on a phone, the compact pair on a desk. */}
      <Button
        type="button"
        variant="ghost"
        className="size-10 p-0 md:size-7"
        aria-label={t("Edit {0}", item.description)}
        onClick={onEdit}
      >
        <Pencil className="size-4 md:size-3.5" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="size-10 p-0 md:size-7"
        aria-label={t("Remove {0}", item.description)}
        onClick={() => setConfirming(true)}
        disabled={pending}
      >
        <Trash2 className="size-4 md:size-3.5" aria-hidden />
      </Button>
    </span>
  ) : null;

  if (confirming) {
    return (
      <li
        role="alertdialog"
        aria-label={t("Remove {0}?", item.description)}
        className={cn(
          "flex flex-wrap items-center gap-2 bg-destructive/10 px-3 py-2.5 md:py-2",
          pending && "opacity-50",
        )}
      >
        <span className="min-w-0 flex-1 basis-full font-medium md:basis-auto">
          {t("Remove {0}?", item.description)}
        </span>
        <Button
          type="button"
          variant="destructive"
          className="h-11 flex-1 md:h-8 md:flex-none"
          onClick={remove}
          disabled={pending}
          autoFocus
        >
          <Trash2 className="size-4" aria-hidden />
          {t("Remove")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 flex-1 md:h-8 md:flex-none"
          onClick={() => setConfirming(false)}
          disabled={pending}
        >
          {t("Cancel")}
        </Button>
      </li>
    );
  }

  return (
    <li className={cn(pending && "opacity-50")}>
      {/* Phone: one card per line. */}
      <div className="flex items-center gap-2 py-2.5 ps-3 pe-1 md:hidden">
        <div className="min-w-0 flex-1">
          <Description item={item} />
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {qty} × {formatPKR(item.unitPricePaisa)}
            {item.discountPaisa > 0
              ? ` · −${formatPKR(item.discountPaisa)}`
              : ""}
          </p>
        </div>
        <span className="shrink-0 font-medium tabular-nums">
          {formatPKR(item.lineTotalPaisa)}
        </span>
        {actions}
      </div>

      {/* Desk: the table row. */}
      <div className={cn("hidden", COLS)}>
        <span className="px-3 py-2">
          <Description item={item} />
        </span>
        <span className="px-3 py-2 text-end tabular-nums">{qty}</span>
        <span className="px-3 py-2 text-end tabular-nums">
          {formatPKR(item.unitPricePaisa)}
        </span>
        <span className="px-3 py-2 text-end tabular-nums text-muted-foreground">
          {item.discountPaisa > 0 ? `−${formatPKR(item.discountPaisa)}` : "—"}
        </span>
        <span className="px-3 py-2 text-end font-medium tabular-nums">
          {formatPKR(item.lineTotalPaisa)}
        </span>
        <span className="px-3 py-2">{actions}</span>
      </div>
    </li>
  );
}

function Description({ item }: { item: JobItem }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="break-words">{item.description}</span>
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
      // Two big halves on a phone; two ordinary buttons on a desk.
      <div className="grid grid-cols-2 gap-2 border-t border-border p-3 md:flex md:flex-wrap">
        <Button
          type="button"
          variant="outline"
          className="h-12 md:h-8"
          onClick={() => setAdding("labour")}
        >
          <Plus className="size-4" aria-hidden />
          {t("Add labour")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12 md:h-8"
          onClick={() => setAdding("part")}
        >
          <Plus className="size-4" aria-hidden />
          {t("Add part")}
        </Button>
      </div>
    );
  }

  return (
    <div className="border-t border-border">
      <EntryRow
        jobCardId={jobCardId}
        kind={adding}
        canSeeCosts={canSeeCosts}
        onDone={() => setAdding(adding)}
        onCancel={() => setAdding(null)}
      />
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

  // Phone: description full width, then Qty / Rate / Discount in one row of
  // three, everything 44px tall. Desk: the same fields in one long line.
  const label = "mb-1 block text-xs text-muted-foreground md:text-[11px]";
  const field = "h-11 md:h-10";

  return (
    <div className={cn("bg-muted/30 px-3 py-3 md:py-2", pending && "opacity-60")}>
      <div className="space-y-3 md:space-y-2" onKeyDown={onKeyDown}>
        <div className="grid grid-cols-3 gap-2 md:flex md:flex-wrap md:items-end">
          <div className="col-span-3 md:min-w-[12rem] md:flex-1">
            <label className={label}>{isPart ? t("Part") : t("Labour")}</label>
            <Input
              ref={descRef}
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
              list={descListId}
              placeholder={isPart ? t("Oil filter") : t("Engine oil change")}
              className={field}
              autoComplete="off"
            />
            <datalist id={descListId}>
              {descSuggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="md:w-16">
            <label className={label}>{t("Qty")}</label>
            <Input
              value={draft.qty}
              onChange={(e) => set({ qty: e.target.value })}
              inputMode="decimal"
              className={cn(field, "text-end tabular-nums")}
            />
          </div>

          <div className="md:w-28">
            <label className={label}>{t("Rate (Rs)")}</label>
            <Input
              value={draft.unitPrice}
              onChange={(e) => set({ unitPrice: e.target.value })}
              inputMode="decimal"
              className={cn(field, "text-end tabular-nums")}
            />
          </div>

          <div className="md:w-24">
            <label className={label}>{t("Discount")}</label>
            <Input
              value={draft.discount}
              onChange={(e) => set({ discount: e.target.value })}
              inputMode="decimal"
              className={cn(field, "text-end tabular-nums")}
            />
          </div>

          <div className="col-span-3 flex items-baseline justify-between md:block md:w-24 md:text-end">
            <span className="text-xs text-muted-foreground md:mb-1 md:block md:text-[11px]">
              {t("Total")}
            </span>
            <span className="block font-medium tabular-nums md:h-10 md:leading-10">
              {previewTotal === null ? "—" : formatPKR(previewTotal)}
            </span>
          </div>
        </div>

        {isPart ? (
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-end">
            <div className="col-span-2">
              <label className={label}>{t("Source (required)")}</label>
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
                      "h-11 flex-1 rounded-lg border px-3 text-sm font-medium capitalize transition-colors md:h-10 md:flex-none md:text-xs",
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
                <div className="md:min-w-[9rem] md:flex-1">
                  <label className={label}>{t("Vendor")}</label>
                  <Input
                    value={draft.vendor}
                    onChange={(e) => set({ vendor: e.target.value })}
                    list={vendorListId}
                    placeholder={t("Which shop")}
                    className={field}
                    autoComplete="off"
                  />
                  <datalist id={vendorListId}>
                    {vendorSuggestions.map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </div>
                <div className="md:w-28">
                  <label className={label}>{t("Cost (Rs)")}</label>
                  <Input
                    value={draft.cost}
                    onChange={(e) => set({ cost: e.target.value })}
                    inputMode="decimal"
                    className={cn(field, "text-end tabular-nums")}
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
          <Button
            type="button"
            onClick={save}
            disabled={pending}
            className="h-12 flex-1 text-base md:h-8 md:flex-none md:text-sm"
          >
            {pending ? t("Saving…") : existing ? t("Save") : t("Add line")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="h-12 md:h-8"
          >
            <X className="size-4" aria-hidden />
            {t("Done")}
          </Button>
          {/* A phone has no Enter-and-Tab rhythm worth advertising. */}
          <span className="hidden text-xs text-muted-foreground md:inline">
            {t("Enter saves and starts the next line")}
          </span>
        </div>
      </div>
    </div>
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
      <div className="col-span-2 md:min-w-[14rem] md:flex-1">
        <label className="mb-1 block text-xs text-muted-foreground md:text-[11px]">
          {t("From the shelf")}
        </label>
        <div className="flex h-11 items-center md:h-10 gap-2 rounded-lg border border-border bg-muted/40 px-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{picked.name}</span>
          {picked.onHand !== null ? (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {picked.onHand} {t(UNIT_LABEL[picked.unit as "pc"]) ?? picked.unit}
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="size-9 p-0 md:size-6"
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
    <div className="col-span-2 md:min-w-[14rem] md:flex-1">
      <label
        htmlFor="stock-search"
        className="mb-1 block text-xs text-muted-foreground md:text-[11px]"
      >
        {t("Shelf item (required)")}
      </label>
      <Input
        id="stock-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Search the shelf…")}
        className="h-11 md:h-10"
        autoComplete="off"
      />
      {rows.length > 0 ? (
        <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-border bg-popover">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex min-h-11 w-full items-center gap-2 px-2 py-1.5 text-start text-sm hover:bg-muted md:min-h-0"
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
