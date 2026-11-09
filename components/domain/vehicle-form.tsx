"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  CustomerPicker,
  type PickedCustomer,
} from "@/components/domain/customer-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createVehicle,
  findVehicleByRegistration,
  updateVehicle,
  type DuplicateVehicle,
} from "@/lib/actions/vehicles";
import { FUEL_TYPES, type Vehicle } from "@/lib/db/schema";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

export function VehicleForm({
  vehicle,
  owner,
  defaultRegistration,
  makes,
  models,
}: {
  vehicle?: Vehicle;
  owner?: PickedCustomer | null;
  defaultRegistration?: string;
  makes: string[];
  models: string[];
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [duplicate, setDuplicate] = useState<DuplicateVehicle | null>(null);
  const makesId = useId();
  const modelsId = useId();

  const editing = Boolean(vehicle);

  function checkDuplicate(value: string) {
    if (!value.trim()) return;
    startTransition(async () => {
      setDuplicate(await findVehicleByRegistration(value, vehicle?.id));
    });
  }

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = editing
        ? await updateVehicle(formData)
        : await createVehicle(formData);

      if (result.ok) {
        toast.success(editing ? t("Vehicle updated") : t("Vehicle added"));
        router.push(`/vehicles/${result.data.id}`);
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setDuplicate(result.duplicate ?? null);
      if (!result.duplicate) toast.error(t(result.error));
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      {vehicle ? <input type="hidden" name="id" value={vehicle.id} /> : null}

      <div className="space-y-2">
        <Label htmlFor="registration">
          {rich(t("Registration {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
        </Label>
        <Input
          id="registration"
          name="registration"
          required
          autoFocus={!editing}
          placeholder={t("MNA-1234")}
          className="h-11 uppercase tabular-nums"
          defaultValue={vehicle?.registration ?? defaultRegistration ?? ""}
          onBlur={(e) => checkDuplicate(e.target.value)}
          aria-invalid={Boolean(fieldErrors.registration) || undefined}
        />
        {duplicate ? (
          <p
            role="alert"
            className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
          >
            {rich(t("{0} is already registered — {1}"), duplicate.registration, <Link
              href={`/vehicles/${duplicate.id}`}
              className="font-medium underline underline-offset-2"
            >
              {t("open that vehicle instead?")}
            </Link>)}
          </p>
        ) : fieldErrors.registration ? (
          <p role="alert" className="text-sm text-destructive">
            {t(fieldErrors.registration)}
          </p>
        ) : null}
      </div>

      {/* Owner changes go through transfer, which writes history. */}
      {editing ? (
        <input type="hidden" name="customerId" value={vehicle?.customerId} />
      ) : (
        <CustomerPicker initial={owner} error={fieldErrors.customerId} />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="make">
            {rich(t("Make {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="make"
            name="make"
            required
            list={makesId}
            placeholder={t("Toyota")}
            className="h-11"
            defaultValue={vehicle?.make ?? ""}
            aria-invalid={Boolean(fieldErrors.make) || undefined}
          />
          {/* Suggestions come from what has been entered before, never a
              fixed list — that list would be wrong within a month. */}
          <datalist id={makesId}>
            {makes.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>

        <div className="space-y-2">
          <Label htmlFor="model">
            {rich(t("Model {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
          </Label>
          <Input
            id="model"
            name="model"
            required
            list={modelsId}
            placeholder={t("Corolla")}
            className="h-11"
            defaultValue={vehicle?.model ?? ""}
            aria-invalid={Boolean(fieldErrors.model) || undefined}
          />
          <datalist id={modelsId}>
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>

        <div className="space-y-2">
          <Label htmlFor="year">{t("Year")}</Label>
          <Input
            id="year"
            name="year"
            type="number"
            inputMode="numeric"
            min={1950}
            max={new Date().getFullYear() + 1}
            className="h-11 tabular-nums"
            defaultValue={vehicle?.year ?? ""}
            aria-invalid={Boolean(fieldErrors.year) || undefined}
          />
          {fieldErrors.year ? (
            <p role="alert" className="text-sm text-destructive">
              {t(fieldErrors.year)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="colour">{t("Colour")}</Label>
          <Input
            id="colour"
            name="colour"
            className="h-11"
            defaultValue={vehicle?.colour ?? ""}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="chassisNo">{t("Chassis number")}</Label>
          <Input
            id="chassisNo"
            name="chassisNo"
            className="h-11 uppercase"
            defaultValue={vehicle?.chassisNo ?? ""}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="engineNo">{t("Engine number")}</Label>
          <Input
            id="engineNo"
            name="engineNo"
            className="h-11 uppercase"
            defaultValue={vehicle?.engineNo ?? ""}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="fuelType">{t("Fuel")}</Label>
          <select
            id="fuelType"
            name="fuelType"
            defaultValue={vehicle?.fuelType ?? ""}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">{t("Not recorded")}</option>
            {FUEL_TYPES.map((f) => (
              <option key={f} value={f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">{t("Notes")}</Label>
        <Textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={vehicle?.notes ?? ""}
        />
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? t("Saving…") : editing ? t("Save changes") : t("Add vehicle")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11"
          onClick={() => router.back()}
        >
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
