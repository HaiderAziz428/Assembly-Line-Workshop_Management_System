"use client";

import { AlertTriangle, Clock, User, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { changeJobStatus, type JobSummary } from "@/lib/actions/jobs";
import { formatPKLongDate } from "@/lib/dates";
import type { JobStatus } from "@/lib/db/schema";
import { ELAPSED_LABEL, elapsedLabel, isOverdue, nextStatuses, STATUS_LABEL } from "@/lib/jobs";
import { formatPKR } from "@/lib/money";
import { formatReg } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * One car on the board. The plate is the largest thing on it — that is what
 * someone is holding the keys to.
 *
 * Status moves via a dropdown rather than drag-and-drop: on a phone, a drag
 * misfires constantly and a two-tap select does not.
 */
export function JobCardTile({ job }: { job: JobSummary }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const overdue = isOverdue(job.promisedAt, job.status);
  const elapsed = elapsedLabel(job.receivedAt);
  const moves = nextStatuses(job.status);

  function onStatusChange(to: string) {
    if (!to) return;

    // Cancelling needs a reason, so it goes through the job page.
    if (to === "cancelled") {
      router.push(`/jobs/${job.id}?cancel=1`);
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", job.id);
      fd.set("status", to);
      const result = await changeJobStatus(fd);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      toast.success(`${job.jobNo} → ${t(STATUS_LABEL[to as JobStatus])}`);
      router.refresh();
    });
  }

  return (
    <article
      className={cn(
        "rounded-xl border bg-card p-3 transition-colors",
        overdue ? "border-destructive/60 bg-destructive/5" : "border-border",
        pending && "opacity-60",
      )}
    >
      <Link href={`/jobs/${job.id}`} className="block">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-lg font-semibold tabular-nums">
            {formatReg(job.registration)}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
            {job.jobNo}
          </span>
        </div>

        <p className="truncate text-sm text-muted-foreground">
          {job.make} {job.model}
        </p>

        <p className="mt-1 flex items-center gap-1.5 truncate text-sm">
          <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          {job.customerName.split(" ")[0]}
        </p>

        {job.assignedTo ? (
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <Wrench className="size-3.5 shrink-0" aria-hidden />
            {job.assignedTo}
          </p>
        ) : null}

        <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
          <span
            className={cn(
              "flex items-center gap-1",
              overdue ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {overdue ? (
              <AlertTriangle className="size-3.5" aria-hidden />
            ) : (
              <Clock className="size-3.5" aria-hidden />
            )}
            {overdue ? t("Overdue") : t(ELAPSED_LABEL[elapsed.slice(-1)]!, elapsed.slice(0, -1))}
          </span>
          <span className="text-muted-foreground">
            {job.itemCount} {job.itemCount === 1 ? t("item") : t("items")}
          </span>
          {job.totalPaisa !== null ? (
            <span className="font-medium tabular-nums">
              {formatPKR(job.totalPaisa)}
            </span>
          ) : null}
        </div>

        {overdue && job.promisedAt ? (
          <p className="mt-1 text-[11px] text-destructive">
            {t("Promised {0}", formatPKLongDate(job.promisedAt))}
          </p>
        ) : null}
      </Link>

      {moves.length > 0 ? (
        <select
          aria-label={t("Change status of {0}", job.jobNo)}
          value=""
          disabled={pending}
          onChange={(e) => onStatusChange(e.target.value)}
          className="mt-2 h-9 w-full rounded-lg border border-input bg-background px-2 text-xs"
        >
          <option value="">{t("Move to…")}</option>
          {moves.map((s) => (
            <option key={s} value={s}>
              {t(STATUS_LABEL[s])}
            </option>
          ))}
        </select>
      ) : null}
    </article>
  );
}
