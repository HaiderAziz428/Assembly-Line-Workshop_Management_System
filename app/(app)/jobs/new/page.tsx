import type { Metadata } from "next";

import { JobCardForm } from "@/components/domain/job-card-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { lastOdometer } from "@/lib/actions/jobs";
import { getVehicle } from "@/lib/actions/vehicles";
import { PK_TIMEZONE } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("New job card") };
}

/**
 * Today at 18:00 in Multan, as the value a `datetime-local` input wants.
 * Built from the Pakistani calendar day, not the server's.
 */
function defaultPromisedAt(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PK_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return `${parts}T18:00`;
}

export default async function NewJobPage({
  searchParams,
}: PageProps<"/jobs/new">) {
  const t = await getT();
  const { vehicleId } = await searchParams;
  const id = typeof vehicleId === "string" ? vehicleId : undefined;

  const record = id ? await getVehicle(id) : null;
  const previousKm = id ? await lastOdometer(id) : null;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("New job card")}
        description={t("Find the car, then record what the customer reported.")}
      />
      <Card>
        <CardContent>
          <JobCardForm
            defaultPromisedAt={defaultPromisedAt()}
            initialLastOdometer={previousKm}
            initialVehicle={
              record
                ? {
                    id: record.vehicle.id,
                    registration: record.vehicle.registration,
                    make: record.vehicle.make,
                    model: record.vehicle.model,
                    ownerName: record.owner.name,
                    ownerPhone: record.owner.phone,
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
