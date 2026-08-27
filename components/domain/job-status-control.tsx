"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { changeJobStatus } from "@/lib/actions/jobs";
import type { JobStatus } from "@/lib/db/schema";
import { nextStatuses, STATUS_LABEL, STATUS_TONE } from "@/lib/jobs";
import { cn } from "@/lib/utils";

export function JobStatusControl({
  jobId,
  status,
}: {
  jobId: string;
  status: JobStatus;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  // The board's Cancel option links here with ?cancel=1, because a
  // cancellation needs a reason and a dropdown cannot ask for one.
  const [cancelOpen, setCancelOpen] = useState(params.get("cancel") === "1");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const moves = nextStatuses(status);

  function move(to: JobStatus, withReason?: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", jobId);
      fd.set("status", to);
      if (withReason) fd.set("reason", withReason);

      const result = await changeJobStatus(fd);
      if (!result.ok) {
        if (to === "cancelled") setReasonError(result.error);
        else toast.error(result.error);
        return;
      }
      setCancelOpen(false);
      toast.success(`Moved to ${STATUS_LABEL[to]}`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={cn(
          "rounded px-2 py-1 text-xs font-medium",
          STATUS_TONE[status],
        )}
      >
        {STATUS_LABEL[status]}
      </span>

      {moves
        .filter((s) => s !== "cancelled")
        .map((to) => (
          <Button
            key={to}
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => move(to)}
          >
            {STATUS_LABEL[to]}
          </Button>
        ))}

      {moves.includes("cancelled") ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => setCancelOpen(true)}
        >
          Cancel job
        </Button>
      ) : null}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this job card?</DialogTitle>
            <DialogDescription>
              A cancelled job cannot be reopened — you would open a new card
              instead. The reason is kept with the record.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Reason</Label>
            <Textarea
              id="cancel-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Customer took the car elsewhere"
              autoFocus
            />
            {reasonError ? (
              <p role="alert" className="text-sm text-destructive">
                {reasonError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCancelOpen(false)}
            >
              Keep it open
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => move("cancelled", reason)}
            >
              {pending ? "Cancelling…" : "Cancel job"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
