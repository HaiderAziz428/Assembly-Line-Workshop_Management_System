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
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createReminder(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setFieldErrors({});
      setOpen(false);
      toast.success("Reminder added");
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
        Add reminder
      </Button>
    );
  }

  return (
    <form action={onSubmit} className="space-y-4 rounded-lg border p-4">
      <input type="hidden" name="vehicleId" value={vehicleId} />

      <div className="flex items-center gap-2 text-sm font-medium">
        <Bell className="size-4" aria-hidden="true" />
        New reminder
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="reminder-label">What is due</Label>
          <Input
            id="reminder-label"
            name="label"
            required
            maxLength={80}
            className="h-10"
            placeholder="Front tyres"
            autoFocus
            aria-invalid={Boolean(fieldErrors.label) || undefined}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-date">Due date</Label>
          <Input id="reminder-date" name="dueDate" type="date" className="h-10" />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-km">Or at km</Label>
          <Input
            id="reminder-km"
            name="dueOdometer"
            inputMode="numeric"
            className="h-10 text-right tabular-nums"
            placeholder={
              latestOdometerKm !== null
                ? String(latestOdometerKm + 5000)
                : "55000"
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-type">Type</Label>
          <select
            id="reminder-type"
            name="type"
            defaultValue="custom"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {REMINDER_TYPES.map((t) => (
              <option key={t} value={t}>
                {REMINDER_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reminder-note">Note</Label>
          <Input id="reminder-note" name="note" className="h-10" />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {latestOdometerKm !== null
          ? `Last recorded reading: ${latestOdometerKm.toLocaleString("en-PK")} km.`
          : "No odometer reading on record for this car yet."}{" "}
        Give a date, a reading, or both.
      </p>

      {fieldErrors.dueDate ? (
        <p role="alert" className="text-sm text-destructive">
          {fieldErrors.dueDate}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Adding…" : "Add reminder"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
