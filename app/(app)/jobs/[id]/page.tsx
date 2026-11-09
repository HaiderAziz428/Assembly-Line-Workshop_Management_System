import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, MessageCircle, Printer, Receipt } from "lucide-react";
import { Suspense } from "react";

import { CreateInvoiceButton } from "@/components/domain/create-invoice-button";
import { JobDetailsForm } from "@/components/domain/job-details-form";
import { JobStatusControl } from "@/components/domain/job-status-control";
import { LineItemsEditor } from "@/components/domain/line-items-editor";
import { MarginPanel } from "@/components/domain/margin-panel";
import { PageHeader } from "@/components/domain/page-header";
import { PhotoUploader } from "@/components/domain/photo-uploader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { invoiceForJob } from "@/lib/actions/invoices";
import { getJobCard } from "@/lib/actions/jobs";
import { listJobPhotos } from "@/lib/actions/photos";
import { getJobMargin } from "@/lib/actions/stock";
import { DESTRUCTIVE_ROLES, getCurrentUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { formatPK } from "@/lib/dates";
import { isOverdue } from "@/lib/jobs";
import { formatPhone, formatReg, toWhatsAppNumber } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata({
  params,
}: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await getJobCard(id);
  return { title: record?.job.jobNo ?? "Job card" };
}

export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const t = await getT();
  const { id } = await params;
  const record = await getJobCard(id);
  if (!record) notFound();

  const { job, vehicle, customer, items } = record;
  const user = await getCurrentUser();
  const admin = isAdminRole(user.role);
  const [invoice, margin, photos] = await Promise.all([
    invoiceForJob(job.id),
    admin ? getJobMargin(job.id) : null,
    listJobPhotos(job.id),
  ]);
  // An invoice can be issued once the work is finished and there is
  // something to charge for.
  const canInvoice =
    (job.status === "ready" || job.status === "delivered") && items.length > 0;
  const overdue = isOverdue(job.promisedAt, job.status);
  // Delivered and cancelled cards are a record of what happened, not a
  // working surface.
  const locked = job.status === "delivered" || job.status === "cancelled";

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={`${job.jobNo} · ${formatReg(vehicle.registration)}`}
          description={`${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ""}`}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            render={<Link href={`/jobs/${job.id}/print`} target="_blank" />}
          >
            <Printer className="size-4" aria-hidden />
            {t("Print job card")}
          </Button>
          {invoice && !invoice.voidedAt ? (
            <Button
              size="lg"
              className="h-11"
              render={<Link href={`/invoices/${invoice.id}`} />}
            >
              <Receipt className="size-4" aria-hidden />
              {invoice.invoiceNo}
            </Button>
          ) : canInvoice ? (
            <CreateInvoiceButton jobCardId={job.id} items={items} />
          ) : (
            <Button size="lg" className="h-11" disabled title={t("Finish the work and add at least one line first")}>
              <Receipt className="size-4" aria-hidden />
              {t("Create invoice")}
            </Button>
          )}
        </div>
      </div>

      {overdue ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4" aria-hidden />
          {t("Promised {0} — this one is late.", formatPK(job.promisedAt!, "d MMM, h:mm a"))}
        </p>
      ) : null}

      <div className="space-y-6">
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={`/customers/${customer.id}`}
                  className="block truncate font-medium underline-offset-4 hover:underline"
                >
                  {customer.name}
                </Link>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {formatPhone(customer.phone)}
                </p>
              </div>
              <Button
                variant="outline"
                render={
                  <a
                    href={`https://wa.me/${toWhatsAppNumber(customer.phone)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
              >
                <MessageCircle className="size-4" aria-hidden />
                {t("WhatsApp")}
              </Button>
            </div>

            <Suspense fallback={null}>
              <JobStatusControl jobId={job.id} status={job.status} />
            </Suspense>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-border pt-3 text-sm sm:grid-cols-4">
              <Fact label={t("Odometer")} value={
                job.odometerKm ? `${job.odometerKm.toLocaleString()} km` : "—"
              } />
              <Fact label={t("Received")} value={formatPK(job.receivedAt, "d MMM, h:mm a")} />
              <Fact
                label={t("Promised")}
                value={job.promisedAt ? formatPK(job.promisedAt, "d MMM, h:mm a") : "—"}
              />
              <Fact
                label={t("Delivered")}
                value={job.deliveredAt ? formatPK(job.deliveredAt, "d MMM, h:mm a") : "—"}
              />
            </dl>
          </CardContent>
        </Card>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Job details")}
          </h2>
          <Card>
            <CardContent>
              {locked ? (
                <ReadOnlyDetails job={job} />
              ) : (
                <JobDetailsForm job={job} />
              )}
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Line items")}
          </h2>
          <LineItemsEditor
            jobCardId={job.id}
            items={items}
            readOnly={locked}
            canSeeCosts={admin}
          />
        </section>

        <section>
          <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("Photos")}
          </h2>
          {/* Never shown on the public invoice link — these are pictures of
              a customer's car and its plate, and the link is unauthenticated
              by design. */}
          <PhotoUploader
            jobCardId={job.id}
            photos={photos}
            canDelete={(DESTRUCTIVE_ROLES as readonly string[]).includes(user.role)}
          />
        </section>

        {margin && items.length > 0 ? (
          <section>
            <h2 className="mb-3 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {t("Margin")}
            </h2>
            <MarginPanel margin={margin} />
          </section>
        ) : null}

        <Link
          href={`/vehicles/${vehicle.id}`}
          className="inline-block text-sm underline underline-offset-4"
        >
          {t("Everything ever done to {0}", formatReg(vehicle.registration))}
        </Link>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 tabular-nums">{value}</dd>
    </div>
  );
}

async function ReadOnlyDetails({
  job,
}: {
  job: { complaint: string; diagnosis: string | null; notes: string | null };
}) {
  const t = await getT();
  return (
    <dl className="space-y-3 text-sm">
      <div>
        <dt className="text-xs text-muted-foreground">{t("Complaint")}</dt>
        <dd className="mt-0.5 whitespace-pre-line">{job.complaint}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{t("Diagnosis")}</dt>
        <dd className="mt-0.5 whitespace-pre-line">
          {job.diagnosis || <span className="text-muted-foreground">—</span>}
        </dd>
      </div>
      {job.notes ? (
        <div>
          <dt className="text-xs text-muted-foreground">{t("Notes")}</dt>
          <dd className="mt-0.5 whitespace-pre-line">{job.notes}</dd>
        </div>
      ) : null}
    </dl>
  );
}
