"use client";

import { useState } from "react";

import { JobCardTile } from "@/components/domain/job-card-tile";
import type { JobSummary } from "@/lib/actions/jobs";
import { ACTIVE_JOB_STATUSES, type JobStatus } from "@/lib/db/schema";
import { isOverdue, STATUS_LABEL } from "@/lib/jobs";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * The shop floor.
 *
 * Desktop gets four columns side by side. Under 768px they become a
 * horizontally swipeable strip with a status filter — the counter is holding
 * a phone in one hand.
 */
export function JobBoard({ jobs }: { jobs: JobSummary[] }) {
  const t = useT();
  const [filter, setFilter] = useState<JobStatus | "all">("all");

  const byStatus = new Map<JobStatus, JobSummary[]>();
  for (const status of ACTIVE_JOB_STATUSES) byStatus.set(status, []);
  for (const job of jobs) byStatus.get(job.status)?.push(job);

  const overdueCount = jobs.filter((j) => isOverdue(j.promisedAt, j.status)).length;
  const visible =
    filter === "all" ? [...ACTIVE_JOB_STATUSES] : ([filter] as JobStatus[]);

  return (
    <>
      {overdueCount > 0 ? (
        <p className="mb-4 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {t("{0} {1} past the promised time.", overdueCount, overdueCount === 1 ? t("car is") : t("cars are"))}
        </p>
      ) : null}

      {/* Filter is a phone convenience; the desktop board shows everything. */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 md:hidden">
        <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
          {t("All ({0})", jobs.length)}</FilterChip>
        {ACTIVE_JOB_STATUSES.map((s) => (
          <FilterChip
            key={s}
            active={filter === s}
            onClick={() => setFilter(s)}
          >
            {t(STATUS_LABEL[s])} ({byStatus.get(s)?.length ?? 0})
          </FilterChip>
        ))}
      </div>

      <div
        className={cn(
          "flex gap-4 overflow-x-auto pb-2",
          "md:grid md:grid-cols-4 md:overflow-visible",
        )}
      >
        {visible.map((status) => {
          const column = byStatus.get(status) ?? [];
          return (
            <section
              key={status}
              className="min-w-[80vw] shrink-0 sm:min-w-[60vw] md:min-w-0"
              aria-label={t(STATUS_LABEL[status])}
            >
              <h2 className="mb-2 flex items-baseline justify-between font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t(STATUS_LABEL[status])}
                <span className="tabular-nums">{column.length}</span>
              </h2>

              <div className="space-y-3">
                {column.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                    {t("Nothing here")}
                  </p>
                ) : (
                  column.map((job) => <JobCardTile key={job.id} job={job} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "min-h-9 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}
