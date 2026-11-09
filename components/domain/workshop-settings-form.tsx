"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateWorkshopSettings } from "@/lib/actions/settings";
import type { ResolvedSettings } from "@/lib/settings";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

/**
 * The workshop's own details.
 *
 * These print on every invoice and PDF, which is why the help text says so:
 * somebody editing this should know they are editing what the customer
 * holds in their hand, not a label on an internal screen.
 */
export function WorkshopSettingsForm({
  settings,
}: {
  settings: ResolvedSettings;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await updateWorkshopSettings(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setFieldErrors({});
      toast.success(t("Workshop details saved — new invoices will use them"));
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="workshopName">
            {rich(t("Name {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="workshopName"
            name="workshopName"
            required
            className="h-11"
            defaultValue={settings.workshopName}
            aria-invalid={Boolean(fieldErrors.workshopName) || undefined}
            aria-describedby={
              fieldErrors.workshopName ? "workshopName-error" : undefined
            }
          />
          {fieldErrors.workshopName ? (
            <p id="workshopName-error" role="alert" className="text-sm text-destructive">
              {t(fieldErrors.workshopName)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="workshopTrade">{t("Trade line")}</Label>
          <Input
            id="workshopTrade"
            name="workshopTrade"
            className="h-11"
            placeholder={t("Auto Repair")}
            defaultValue={settings.workshopTrade}
          />
          <p className="text-xs text-muted-foreground">
            {t("The small line under the name on the invoice.")}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="workshopAddress">
          {rich(t("Address {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
        </Label>
        <Input
          id="workshopAddress"
          name="workshopAddress"
          required
          className="h-11"
          defaultValue={settings.workshopAddress}
          aria-invalid={Boolean(fieldErrors.workshopAddress) || undefined}
          aria-describedby={
            fieldErrors.workshopAddress ? "workshopAddress-error" : undefined
          }
        />
        {fieldErrors.workshopAddress ? (
          <p id="workshopAddress-error" role="alert" className="text-sm text-destructive">
            {t(fieldErrors.workshopAddress)}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="workshopPhone">
          {rich(t("Phone {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
        </Label>
        <Input
          id="workshopPhone"
          name="workshopPhone"
          required
          className="h-11"
          defaultValue={settings.workshopPhone}
          aria-invalid={Boolean(fieldErrors.workshopPhone) || undefined}
        />
        <p className="text-xs text-muted-foreground">
          {t("Printed in the invoice footer. Type it the way you want it read.")}
        </p>
      </div>

      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? t("Saving…") : t("Save workshop details")}
      </Button>
    </form>
  );
}
