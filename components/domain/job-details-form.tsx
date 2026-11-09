"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateJobCard } from "@/lib/actions/jobs";
import type { JobCard } from "@/lib/db/schema";
import { useT } from "@/lib/i18n/client";

/** `datetime-local` wants the wall clock, not an ISO instant. */
function toLocalInput(d: Date | null): string {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Complaint and diagnosis are edited in place — this is the working screen. */
export function JobDetailsForm({ job }: { job: JobCard }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dirty, setDirty] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await updateJobCard(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setFieldErrors({});
      setDirty(false);
      toast.success(t("Job card updated"));
      router.refresh();
    });
  }

  return (
    <form action={onSubmit} onChange={() => setDirty(true)} className="space-y-4">
      <input type="hidden" name="id" value={job.id} />

      <div className="space-y-2">
        <Label htmlFor="complaint">{t("Complaint")}</Label>
        <Textarea
          id="complaint"
          name="complaint"
          rows={2}
          required
          defaultValue={job.complaint}
          aria-invalid={Boolean(fieldErrors.complaint) || undefined}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="diagnosis">{t("Diagnosis")}</Label>
        <Textarea
          id="diagnosis"
          name="diagnosis"
          rows={2}
          defaultValue={job.diagnosis ?? ""}
          placeholder={t("What did we find?")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="odometerKm">{t("Odometer (km)")}</Label>
          <Input
            id="odometerKm"
            name="odometerKm"
            type="number"
            inputMode="numeric"
            required
            defaultValue={job.odometerKm ?? ""}
            className="h-11 tabular-nums"
            aria-invalid={Boolean(fieldErrors.odometerKm) || undefined}
          />
          {fieldErrors.odometerKm ? (
            <p role="alert" className="text-sm text-destructive">
              {t(fieldErrors.odometerKm)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="promisedAt">{t("Promised")}</Label>
          <Input
            id="promisedAt"
            name="promisedAt"
            type="datetime-local"
            defaultValue={toLocalInput(job.promisedAt)}
            className="h-11"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignedTo">{t("Mechanic")}</Label>
          <Input
            id="assignedTo"
            name="assignedTo"
            defaultValue={job.assignedTo ?? ""}
            className="h-11"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">{t("Notes")}</Label>
        <Textarea id="notes" name="notes" rows={2} defaultValue={job.notes ?? ""} />
      </div>

      <Button type="submit" disabled={pending || !dirty}>
        {pending ? t("Saving…") : dirty ? t("Save changes") : t("Saved")}
      </Button>
    </form>
  );
}
