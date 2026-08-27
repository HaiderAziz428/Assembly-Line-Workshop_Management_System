import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/domain/page-header";
import { TransferForm } from "@/components/domain/transfer-form";
import { Card, CardContent } from "@/components/ui/card";
import { getVehicle } from "@/lib/actions/vehicles";
import { formatPhone, formatReg } from "@/lib/phone";

export const metadata: Metadata = { title: "Transfer owner" };

export default async function TransferPage({
  params,
}: PageProps<"/vehicles/[id]/transfer">) {
  const { id } = await params;
  const record = await getVehicle(id);
  if (!record) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={`Transfer ${formatReg(record.vehicle.registration)}`}
        description={`Currently owned by ${record.owner.name} · ${formatPhone(record.owner.phone)}`}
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
