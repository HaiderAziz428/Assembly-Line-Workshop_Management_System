import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PrintTrigger } from "@/components/domain/print-trigger";
import { getJobCard } from "@/lib/actions/jobs";
import { formatPK, formatPKLongDate } from "@/lib/dates";
import { WORKSHOP_LOCATION, WORKSHOP_NAME, WORKSHOP_PHONE } from "@/lib/navigation";
import { formatPhone, formatReg } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Print job card") };
}

/**
 * The mechanic's copy. Deliberately without prices — this sheet goes to the
 * floor, not to the customer, and a price list in the bay invites arguments
 * nobody at the counter is there to have.
 */
export default async function PrintJobPage({
  params,
}: PageProps<"/jobs/[id]/print">) {
  const t = await getT();
  const { id } = await params;
  const record = await getJobCard(id);
  if (!record) notFound();

  const { job, vehicle, customer, items } = record;
  const labour = items.filter((i) => i.kind === "labour");
  const parts = items.filter((i) => i.kind === "part");

  return (
    <>
      <PrintTrigger />

      <div className="print-sheet mx-auto max-w-[210mm] bg-white p-8 text-black">
        <header className="flex items-start justify-between border-b-2 border-black pb-3">
          <div>
            <h1 className="font-display text-2xl leading-none tracking-wide">
              {WORKSHOP_NAME.toUpperCase()}
            </h1>
            <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-neutral-600">
              {t("Car Workshop — Multan")}
            </p>
            <p className="mt-1 text-[10px] text-neutral-600">
              {WORKSHOP_LOCATION} · {WORKSHOP_PHONE}
            </p>
          </div>
          <div className="text-end">
            <p className="font-mono text-lg font-bold">{job.jobNo}</p>
            <p className="text-[11px] text-neutral-600">
              {formatPKLongDate(job.receivedAt)}
            </p>
          </div>
        </header>

        <section className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
          <Field label={t("Registration")} value={formatReg(vehicle.registration)} big />
          <Field
            label={t("Vehicle")}
            value={`${vehicle.make} ${vehicle.model}${vehicle.year ? ` · ${vehicle.year}` : ""}`}
          />
          <Field label={t("Customer")} value={customer.name} />
          <Field label={t("Phone")} value={formatPhone(customer.phone)} />
          <Field
            label={t("Odometer")}
            value={job.odometerKm ? `${job.odometerKm.toLocaleString()} km` : "—"}
          />
          <Field
            label={t("Promised")}
            value={job.promisedAt ? formatPK(job.promisedAt, "d MMM, h:mm a") : "—"}
          />
          <Field label={t("Mechanic")} value={job.assignedTo || "—"} />
          <Field label={t("Received")} value={formatPK(job.receivedAt, "d MMM, h:mm a")} />
        </section>

        <section className="mt-4">
          <SectionTitle>{t("Complaint")}</SectionTitle>
          <p className="mt-1 whitespace-pre-line text-sm">{job.complaint}</p>
        </section>

        {job.diagnosis ? (
          <section className="mt-3">
            <SectionTitle>{t("Diagnosis")}</SectionTitle>
            <p className="mt-1 whitespace-pre-line text-sm">{job.diagnosis}</p>
          </section>
        ) : null}

        <section className="mt-4">
          <SectionTitle>{t("Work to do")}</SectionTitle>
          {items.length === 0 ? (
            <p className="mt-1 text-sm text-neutral-500">
              {t("Nothing listed — fill in below.")}
            </p>
          ) : (
            <div className="mt-1 grid grid-cols-2 gap-x-8">
              <Checklist title={t("Labour")} rows={labour} />
              <Checklist title={t("Parts")} rows={parts} />
            </div>
          )}
        </section>

        <section className="mt-4">
          <SectionTitle>{t("Mechanic’s notes")}</SectionTitle>
          <div className="mt-1 space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="border-b border-dotted border-neutral-400" />
            ))}
          </div>
        </section>

        <footer className="mt-6 flex items-end justify-between gap-8 pt-4">
          <Signature label={t("Mechanic")} />
          <Signature label={t("Checked by")} />
          <Signature label={t("Customer")} />
        </footer>
      </div>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="border-b border-neutral-300 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-600">
      {children}
    </h2>
  );
}

function Field({
  label,
  value,
  big,
}: {
  label: string;
  value: string;
  big?: boolean;
}) {
  return (
    <div>
      <p className="text-[9px] uppercase tracking-[0.16em] text-neutral-500">
        {label}
      </p>
      <p className={big ? "text-xl font-bold tabular-nums" : "tabular-nums"}>
        {value}
      </p>
    </div>
  );
}

function Checklist({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; description: string; qty: string; partSource: string | null }[];
}) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-500">
        {title}
      </p>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-neutral-400">—</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start gap-2">
              {/* A box the mechanic ticks with a pen. */}
              <span className="mt-[3px] inline-block size-3 shrink-0 border border-black" />
              <span>
                {r.description}
                {Number(r.qty) !== 1 ? (
                  <span className="text-neutral-500"> ×{Number(r.qty)}</span>
                ) : null}
                {r.partSource ? (
                  <span className="text-[10px] uppercase text-neutral-500">
                    {" "}
                    ({r.partSource})
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Signature({ label }: { label: string }) {
  return (
    <div className="flex-1">
      <div className="h-10 border-b border-black" />
      <p className="mt-1 text-[9px] uppercase tracking-[0.16em] text-neutral-500">
        {label}
      </p>
    </div>
  );
}
