"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateInvoiceSettings } from "@/lib/actions/settings";
import { bpToPercent, type ResolvedSettings } from "@/lib/settings";

export function InvoiceSettingsForm({
  settings,
}: {
  settings: ResolvedSettings;
}) {
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [prefix, setPrefix] = useState(settings.invoicePrefix);

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await updateInvoiceSettings(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setFieldErrors({});
      toast.success("Invoice settings saved");
    });
  }

  const year = new Date().getFullYear();
  const sample = `${(prefix || "INV").toUpperCase()}-${year}-0042`;

  return (
    <form action={onSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="invoicePrefix">
            Number prefix <span className="text-muted-foreground">(required)</span>
          </Label>
          <Input
            id="invoicePrefix"
            name="invoicePrefix"
            required
            maxLength={8}
            className="h-11 uppercase"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            aria-invalid={Boolean(fieldErrors.invoicePrefix) || undefined}
            aria-describedby="invoicePrefix-help"
          />
          <p id="invoicePrefix-help" className="text-xs text-muted-foreground">
            Next invoice would read{" "}
            <span className="font-medium tabular-nums text-foreground">{sample}</span>.
            Invoices already issued keep the number they were printed with.
          </p>
          {fieldErrors.invoicePrefix ? (
            <p role="alert" className="text-sm text-destructive">
              {fieldErrors.invoicePrefix}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="defaultTaxPercent">Default tax %</Label>
          <Input
            id="defaultTaxPercent"
            name="defaultTaxPercent"
            inputMode="decimal"
            className="h-11 text-right tabular-nums"
            defaultValue={bpToPercent(settings.defaultTaxBp)}
            aria-invalid={Boolean(fieldErrors.defaultTaxBp) || undefined}
          />
          <p className="text-xs text-muted-foreground">
            Filled in when an invoice is created; it can still be changed on
            the invoice itself. Leave at 0 if you do not charge sales tax.
          </p>
          {fieldErrors.defaultTaxBp ? (
            <p role="alert" className="text-sm text-destructive">
              {fieldErrors.defaultTaxBp}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="invoiceFooter">Footer note</Label>
        <Textarea
          id="invoiceFooter"
          name="invoiceFooter"
          rows={2}
          defaultValue={settings.invoiceFooter}
        />
        <p className="text-xs text-muted-foreground">
          The line printed under the total, above the bank details.
        </p>
      </div>

      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? "Saving…" : "Save invoice settings"}
      </Button>
    </form>
  );
}
