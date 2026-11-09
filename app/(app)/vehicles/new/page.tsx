import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { VehicleForm } from "@/components/domain/vehicle-form";
import { Card, CardContent } from "@/components/ui/card";
import { getCustomer } from "@/lib/actions/customers";
import { listMakes, listModels } from "@/lib/actions/vehicles";
import { normaliseReg } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Add vehicle") };
}

export default async function NewVehiclePage({
  searchParams,
}: PageProps<"/vehicles/new">) {
  const t = await getT();
  const { q, customerId } = await searchParams;

  const prefill = typeof q === "string" ? q.trim() : "";
  const ownerId = typeof customerId === "string" ? customerId : undefined;

  const [makes, models, ownerRecord] = await Promise.all([
    listMakes(),
    listModels(),
    ownerId ? getCustomer(ownerId) : null,
  ]);

  // Arriving from a failed search: if it looks like a plate, prefill it.
  const reg = normaliseReg(prefill);
  const looksLikeReg =
    reg.length >= 3 && reg.length < 12 && /[A-Z]/.test(reg) && /\d/.test(reg);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("Add vehicle")}
        description={t("Registration, make, model and owner are required.")}
      />
      <Card>
        <CardContent>
          <VehicleForm
            makes={makes}
            models={models}
            defaultRegistration={looksLikeReg ? prefill : ""}
            owner={
              ownerRecord
                ? {
                    id: ownerRecord.customer.id,
                    name: ownerRecord.customer.name,
                    phone: ownerRecord.customer.phone,
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
