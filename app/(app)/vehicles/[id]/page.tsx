import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRight, MessageCircle, Pencil, Plus } from "lucide-react";

import { AddReminderForm } from "@/components/domain/add-reminder-form";
import { OwnershipHistory } from "@/components/domain/ownership-history";
import { PageHeader } from "@/components/domain/page-header";
import { ReminderRow } from "@/components/domain/reminder-row";
import { ServiceHistory } from "@/components/domain/service-history";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getVehicleHistory } from "@/lib/actions/jobs";
import { listRemindersForVehicle } from "@/lib/actions/reminders";
import { getVehicle } from "@/lib/actions/vehicles";
import { todayPK } from "@/lib/periods";
import { formatPhone, formatReg, toWhatsAppNumber } from "@/lib/phone";
import { getSettings } from "@/lib/settings-db";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata({
  params,
}: PageProps<"/vehicles/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await getVehicle(id);
  return {
    title: record ? formatReg(record.vehicle.registration) : "Vehicle",
  };
}

/**
 * The most important page in the application. The sections are laid out now
 * even where they are empty, so later phases fill a shape that already exists
 * rather than renegotiating this page every time.
 */
export default async function VehiclePage({ params }: PageProps<"/vehicles/[id]">) {
  const t = await getT();
  const { id } = await params;
  const record = await getVehicle(id);
  if (!record) notFound();

  const { vehicle, owner, history } = record;
  const [service, openReminders, settings] = await Promise.all([
    getVehicleHistory(vehicle.id),
    listRemindersForVehicle(vehicle.id),
    getSettings(),
  ]);

  // The highest reading on any job card, not the most recent: odometers are
  // typed by hand and a slipped digit should not make a car appear to have
  // travelled backwards.
  const latestOdometerKm = openReminders[0]?.latestOdometerKm ?? null;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={formatReg(vehicle.registration)}
          description={[
            vehicle.make,
            vehicle.model,
            vehicle.year ? String(vehicle.year) : null,
            vehicle.colour,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            render={<Link href={`/vehicles/${vehicle.id}/edit`} />}
          >
            <Pencil className="size-4" aria-hidden />
            {t("Edit")}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            render={<Link href={`/vehicles/${vehicle.id}/transfer`} />}
          >
            <ArrowLeftRight className="size-4" aria-hidden />
            {t("Transfer")}
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        {/* Owner sits above the technical details: the counter needs the
            person before they need the chassis number. */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t("Current owner")}</p>
              <Link
                href={`/customers/${owner.id}`}
                className="block truncate text-lg font-medium underline-offset-4 hover:underline"
              >
                {owner.name}
              </Link>
              <p className="text-sm text-muted-foreground tabular-nums">
                {formatPhone(owner.phone)}
              </p>
            </div>
            <Button
              size="lg"
              className="h-11"
              render={
                <a
                  href={`https://wa.me/${toWhatsAppNumber(owner.phone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <MessageCircle className="size-4" aria-hidden />
              {t("WhatsApp")}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-3">
            <Detail label={t("Chassis")} value={vehicle.chassisNo} mono />
            <Detail label={t("Engine")} value={vehicle.engineNo} mono />
            <Detail
              label={t("Fuel")}
              value={vehicle.fuelType ? vehicle.fuelType.toUpperCase() : null}
            />
            {vehicle.notes ? (
              <div className="sm:col-span-3">
                <p className="text-xs text-muted-foreground">{t("Notes")}</p>
                <p className="mt-0.5 text-sm whitespace-pre-line">
                  {vehicle.notes}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Section title={t("Service history")}>
          <ServiceHistory
            entries={service.entries}
            visitCount={service.visitCount}
            totalSpendPaisa={service.totalSpendPaisa}
          />
        </Section>

        <Section title={t("Reminders")}>
          <div className="space-y-4">
            {openReminders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("Nothing outstanding for this car. Reminders are offered when a job card is delivered, and can be added here by hand.")}
              </p>
            ) : (
              <Card className="overflow-hidden p-0">
                <ul className="divide-y divide-border">
                  {openReminders.map((row) => (
                    <ReminderRow
                      key={row.id}
                      row={row}
                      today={todayPK()}
                      workshopName={settings.workshopName}
                      workshopPhone={settings.workshopPhone}
                    />
                  ))}
                </ul>
              </Card>
            )}
            <AddReminderForm
              vehicleId={vehicle.id}
              latestOdometerKm={latestOdometerKm}
            />
          </div>
        </Section>

        <Section title={t("Ownership history")}>
          <OwnershipHistory entries={history} currentOwnerId={owner.id} />
        </Section>

        <div className="pt-2">
          <Button
            size="lg"
            className="h-11"
            render={<Link href={`/jobs/new?vehicleId=${vehicle.id}`} />}
          >
            <Plus className="size-4" aria-hidden />
            {t("Open new job card")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Detail({
  label,
  value,
  mono,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-sm ${mono ? "font-mono" : ""}`}>
        {value ? value : <span className="text-muted-foreground">—</span>}
      </p>
    </div>
  );
}
