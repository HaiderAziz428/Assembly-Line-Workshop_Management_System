"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { CustomerPicker } from "@/components/domain/customer-picker";
import { Button } from "@/components/ui/button";
import { transferVehicleOwner } from "@/lib/actions/vehicles";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

export function TransferForm({
  vehicleId,
  registration,
  currentOwnerName,
}: {
  vehicleId: string;
  registration: string;
  currentOwnerName: string;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await transferVehicleOwner(formData);

      if (result.ok) {
        toast.success(t("{0} transferred", registration));
        router.push(`/vehicles/${vehicleId}`);
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      toast.error(t(result.error));
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <input type="hidden" name="vehicleId" value={vehicleId} />

      <CustomerPicker error={fieldErrors.customerId} />

      <div className="flex gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          {rich(t("Past job cards and invoices stay with {0}. They belong to the person who paid, and are never moved to the new owner."), <span className="font-medium">{currentOwnerName}</span>)}
        </p>
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? t("Transferring…") : t("Confirm transfer")}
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
