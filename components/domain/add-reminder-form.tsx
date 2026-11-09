"use client";

import { Bell, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createReminder } from "@/lib/actions/reminders";
import { REMINDER_TYPES } from "@/lib/db/schema";
import { REMINDER_TYPE_LABEL } from "@/lib/reminders";
import { useT } from "@/lib/i18n/client";

/**
 * Adding a reminder by hand.
 *
 * The rules cover the routine cases; this is for the ones the mechanic
 * spotted and nobody billed for — "front tyres will need doing by winter".
 */
export function AddReminderForm({
  vehicleId,
  latestOdometerKm,
}: {
  vehicleId: string;
  latestOdometerKm: number | null;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createReminder(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setFieldErrors({});
      setOpen(false);
      toast.success(t("Reminder added"));
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("Add reminder")}
      </Button>
    );
  }

  return (
    <form action={onSubmit} className="space-y-4 rounded-lg border p-4">
      <input type="hidden" name="vehicleId" value={vehicleId} />

      <div className="flex items-center gap-2 text-sm font-medium">
        <Bell className="size-4" aria-hidden="true" />
        {t("New reminder")}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="reminder-label">{t("What is due")}</Label>
          <Input
            id="reminder-label"
            name="label"
            required
            maxLength={80}
            className="h-10"
            placeholder={t("Front tyres")}
            autoFocus
            aria-invalid={Boolean(fieldErrors.label) || undefined}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-date">{t("Due date")}</Label>
          <Input id="reminder-date" name="dueDate" type="date" className="h-10" />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-km">{t("Or at km")}</Label>
          <Input
            id="reminder-km"
            name="dueOdometer"
            inputMode="numeric"
            className="h-10 text-end tabular-nums"
            placeholder={
              latestOdometerKm !== null
                ? String(latestOdometerKm + 5000)
                : "55000"
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-type">{t("Type")}</Label>
          <select
            id="reminder-type"
            name="type"
            defaultValue="custom"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {REMINDER_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(REMINDER_TYPE_LABEL[type])}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-note">{t("Note")}</Label>
          <Input id="reminder-note" name="note" className="h-10" />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("{0} Give a date, a reading, or both.", latestOdometerKm !== null ? t("Last recorded reading: {0} km.", latestOdometerKm.toLocaleString("en-PK")) : t("No odometer reading on record for this car yet."))}
      </p>

      {fieldErrors.dueDate ? (
        <p role="alert" className="text-sm text-destructive">
          {t(fieldErrors.dueDate)}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("Adding…") : t("Add reminder")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setOpen(false)}
        >
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
