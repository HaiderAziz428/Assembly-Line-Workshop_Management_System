import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getCurrentUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { DeleteVehicleButton } from "@/components/domain/delete-vehicle-button";
import { PageHeader } from "@/components/domain/page-header";
import { VehicleForm } from "@/components/domain/vehicle-form";
import { Card, CardContent } from "@/components/ui/card";
import { getVehicle, listMakes, listModels } from "@/lib/actions/vehicles";
import { formatReg } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Edit vehicle") };
}

export default async function EditVehiclePage({
  params,
}: PageProps<"/vehicles/[id]/edit">) {
  const t = await getT();
  const { id } = await params;
  const record = await getVehicle(id);
  if (!record) notFound();
  const user = await getCurrentUser();

  const [makes, models] = await Promise.all([
    listMakes(),
    listModels(record.vehicle.make),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("Edit {0}", formatReg(record.vehicle.registration))}
        description={t("To change the owner, use Transfer — it records the handover.")}
      />
      <Card>
        <CardContent>
          <VehicleForm vehicle={record.vehicle} makes={makes} models={models} />
        </CardContent>
      </Card>

      {isAdminRole(user.role) ? (
      <div className="mt-8 border-t border-border pt-6">
        <p className="mb-3 text-sm text-muted-foreground">
          {t("Removing a vehicle hides it from lists and search. Its history stays in the database.")}
        </p>
        <DeleteVehicleButton
          id={record.vehicle.id}
          registration={formatReg(record.vehicle.registration)}
        />
      </div>
      ) : null}
    </div>
  );
}
