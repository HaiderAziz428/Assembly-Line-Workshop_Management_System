import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { JobBoard } from "@/components/domain/job-board";
import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listActiveJobs, listFinishedJobs } from "@/lib/actions/jobs";
import { formatPK } from "@/lib/dates";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/jobs";
import { formatPKR } from "@/lib/money";
import { formatReg } from "@/lib/phone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Jobs" };

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { tab } = await searchParams;
  const showHistory = tab === "history";

  const [active, finished] = await Promise.all([
    listActiveJobs(),
    showHistory ? listFinishedJobs() : Promise.resolve([]),
  ]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Jobs"
          description={
            showHistory
              ? "Delivered and cancelled job cards."
              : `${active.length} ${active.length === 1 ? "car" : "cars"} in the workshop.`
          }
        />
        <Button size="lg" className="h-11" render={<Link href="/jobs/new" />}>
          <Plus className="size-4" aria-hidden />
          New job card
        </Button>
      </div>

      <nav className="mb-4 flex gap-1 border-b border-border" aria-label="Job views">
        <Tab href="/jobs" active={!showHistory}>
          Board
        </Tab>
        <Tab href="/jobs?tab=history" active={showHistory}>
          History
        </Tab>
      </nav>

      {showHistory ? (
        <HistoryList jobs={finished} />
      ) : active.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Nothing in the workshop. Open a job card when the next car arrives.
        </Card>
      ) : (
        <JobBoard jobs={active} />
      )}
    </>
  );
}

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "border-foreground text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}

function HistoryList({
  jobs,
}: {
  jobs: Awaited<ReturnType<typeof listFinishedJobs>>;
}) {
  if (jobs.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        No delivered or cancelled jobs yet.
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border">
        {jobs.map((job) => (
          <li key={job.id}>
            <Link
              href={`/jobs/${job.id}`}
              className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted"
            >
              <span className="font-mono text-xs text-muted-foreground">
                {job.jobNo}
              </span>
              <span className="font-medium tabular-nums">
                {formatReg(job.registration)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                {job.make} {job.model} · {job.customerName}
              </span>
              <span
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium",
                  STATUS_TONE[job.status],
                )}
              >
                {STATUS_LABEL[job.status]}
              </span>
              <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">
                {formatPK(job.receivedAt)}
              </span>
              <span className="w-24 text-right text-sm font-medium tabular-nums">
                {formatPKR(job.totalPaisa)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
