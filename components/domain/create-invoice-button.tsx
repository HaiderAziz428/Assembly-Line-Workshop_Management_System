"use client";

import { Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInvoiceFromJob } from "@/lib/actions/invoices";
import type { JobItem } from "@/lib/db/schema";
import { invoiceTotals } from "@/lib/invoices";
import { formatPKR, toPaisa } from "@/lib/money";
import { useT } from "@/lib/i18n/client";

/**
 * Issuing is irreversible, so the confirmation shows exactly what is about
 * to be frozen — the lines and the total — before the button is pressed.
 */
export function CreateInvoiceButton({
  jobCardId,
  items,
  defaultTaxPercent = 0,
}: {
  jobCardId: string;
  items: JobItem[];
  defaultTaxPercent?: number;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [discount, setDiscount] = useState("");
  const [taxPercent, setTaxPercent] = useState(String(defaultTaxPercent));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const preview = (() => {
    try {
      return invoiceTotals({
        lineTotalsPaisa: items.map((i) => i.lineTotalPaisa),
        discountPaisa: discount.trim() ? toPaisa(discount) : 0,
        taxPercent: Number(taxPercent) || 0,
      });
    } catch {
      return null;
    }
  })();

  function issue() {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("jobCardId", jobCardId);
      if (discount.trim()) fd.set("discount", discount);
      fd.set("taxPercent", taxPercent || "0");

      const result = await createInvoiceFromJob(fd);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      setOpen(false);
      toast.success(t("{0} issued", result.data.invoiceNo ?? t("Invoice")));
      router.push(`/invoices/${result.data.id}`);
    });
  }

  return (
    <>
      <Button size="lg" className="h-11" onClick={() => setOpen(true)}>
        <Receipt className="size-4" aria-hidden />
        {t("Create invoice")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("Issue an invoice for this job?")}</DialogTitle>
            <DialogDescription>
              {t("These lines and this total are copied onto the invoice and frozen there. Editing the job card afterwards will not change it — a mistake means voiding and reissuing.")}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-52 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="px-3 py-1.5">{i.description}</td>
                    <td className="w-14 px-2 py-1.5 text-end tabular-nums">
                      {Number(i.qty)}
                    </td>
                    <td className="w-24 px-3 py-1.5 text-end tabular-nums">
                      {formatPKR(i.lineTotalPaisa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-32">
              <Label htmlFor="inv-discount">{t("Discount (Rs)")}</Label>
              <Input
                id="inv-discount"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                inputMode="decimal"
                className="mt-1 h-11 text-end tabular-nums"
                placeholder="0"
              />
            </div>
            <div className="w-28">
              <Label htmlFor="inv-tax">{t("Tax (%)")}</Label>
              <Input
                id="inv-tax"
                value={taxPercent}
                onChange={(e) => setTaxPercent(e.target.value)}
                inputMode="decimal"
                className="mt-1 h-11 text-end tabular-nums"
              />
            </div>
          </div>

          {preview ? (
            <dl className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("Subtotal")}</dt>
                <dd className="tabular-nums">{formatPKR(preview.subtotalPaisa)}</dd>
              </div>
              {preview.discountPaisa > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t("Discount")}</dt>
                  <dd className="tabular-nums">− {formatPKR(preview.discountPaisa)}</dd>
                </div>
              ) : null}
              {preview.taxPaisa > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t("Tax")}</dt>
                  <dd className="tabular-nums">{formatPKR(preview.taxPaisa)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-border pt-1 text-base font-semibold">
                <dt>{t("Total")}</dt>
                <dd className="tabular-nums">{formatPKR(preview.totalPaisa)}</dd>
              </div>
            </dl>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {t(error)}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t("Not yet")}
            </Button>
            <Button type="button" onClick={issue} disabled={pending}>
              {pending ? t("Issuing…") : t("Issue invoice")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
