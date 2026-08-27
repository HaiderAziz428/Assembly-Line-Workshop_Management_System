"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  VehiclePicker,
  type PickedVehicle,
} from "@/components/domain/vehicle-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createJobCard, lastOdometer } from "@/lib/actions/jobs";

export function JobCardForm({
  initialVehicle,
  initialLastOdometer,
  defaultPromisedAt,
}: {
  initialVehicle?: PickedVehicle | null;
  initialLastOdometer?: number | null;
  defaultPromisedAt: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [previousKm, setPreviousKm] = useState<number | null>(
    initialLastOdometer ?? null,
  );
  const [odometer, setOdometer] = useState("");

  /**
   * A lower reading usually means the cluster was replaced, which happens
   * often enough here that blocking it would be wrong. Warn and move on.
   */
  const odoValue = Number(odometer);
  const lowerThanLast =
    previousKm !== null &&
    odometer.trim() !== "" &&
    Number.isFinite(odoValue) &&
    odoValue < previousKm;

  function onPickVehicle(v: PickedVehicle | null) {
    if (!v) {
      setPreviousKm(null);
      return;
    }
    startTransition(async () => {
      const km = await lastOdometer(v.id);
      setPreviousKm(km);
      // Prefill with the last reading — it is the closest true value, and
      // the counter only has to change the digits that moved.
      if (km !== null) setOdometer(String(km));
    });
  }

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createJobCard(formData);
      if (result.ok) {
        toast.success(`${result.data.jobNo ?? "Job card"} opened`);
        router.push(`/jobs/${result.data.id}`);
        return;
      }
      setFieldErrors(result.fieldErrors ?? {});
      toast.error(result.error);
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <VehiclePicker
        initial={initialVehicle}
        error={fieldErrors.vehicleId}
        onPick={onPickVehicle}
      />

      <div className="space-y-2">
        <Label htmlFor="complaint">
          Complaint <span className="text-muted-foreground">(required)</span>
        </Label>
        <Textarea
          id="complaint"
          name="complaint"
          rows={3}
          required
          placeholder="What did the customer say is wrong?"
          aria-invalid={Boolean(fieldErrors.complaint) || undefined}
        />
        {fieldErrors.complaint ? (
          <p role="alert" className="text-sm text-destructive">
            {fieldErrors.complaint}
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="odometerKm">
            Odometer (km){" "}
            <span className="text-muted-foreground">(required)</span>
          </Label>
          <Input
            id="odometerKm"
            name="odometerKm"
            type="number"
            inputMode="numeric"
            min={0}
            required
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
            className="h-11 tabular-nums"
            aria-invalid={Boolean(fieldErrors.odometerKm) || undefined}
          />
          {fieldErrors.odometerKm ? (
            <p role="alert" className="text-sm text-destructive">
              {fieldErrors.odometerKm}
            </p>
          ) : lowerThanLast ? (
            <p
              role="status"
              className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
            >
              Lower than the last reading of{" "}
              <span className="font-medium tabular-nums">
                {previousKm?.toLocaleString()} km
              </span>
              . Saving anyway is fine if the cluster was replaced.
            </p>
          ) : previousKm !== null ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              Last recorded: {previousKm.toLocaleString()} km
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              No previous reading for this vehicle.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="promisedAt">Promised</Label>
          <Input
            id="promisedAt"
            name="promisedAt"
            type="datetime-local"
            defaultValue={defaultPromisedAt}
            className="h-11"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignedTo">Mechanic</Label>
          <Input
            id="assignedTo"
            name="assignedTo"
            className="h-11"
            placeholder="Who is working on it"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" name="notes" rows={2} />
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? "Opening…" : "Open job card"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
