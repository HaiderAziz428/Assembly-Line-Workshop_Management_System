import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/domain/page-header";
import { TransferForm } from "@/components/domain/transfer-form";
import { Card, CardContent } from "@/components/ui/card";
import { getVehicle } from "@/lib/actions/vehicles";
import { formatPhone, formatReg } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Transfer owner") };
}

export default async function TransferPage({
  params,
}: PageProps<"/vehicles/[id]/transfer">) {
  const t = await getT();
  const { id } = await params;
  const record = await getVehicle(id);
  if (!record) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("Transfer {0}", formatReg(record.vehicle.registration))}
        description={t("Currently owned by {0} · {1}", record.owner.name, formatPhone(record.owner.phone))}
      />
      <Card>
        <CardContent>
          <TransferForm
            vehicleId={record.vehicle.id}
            registration={formatReg(record.vehicle.registration)}
            currentOwnerName={record.owner.name}
          />
        </CardContent>
      </Card>
    </div>
  );
}
