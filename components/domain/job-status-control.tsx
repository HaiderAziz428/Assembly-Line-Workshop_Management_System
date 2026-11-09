"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ReminderConfirmDialog } from "@/components/domain/reminder-confirm-dialog";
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
import {
  suggestRemindersForJob,
  type SuggestedReminder,
} from "@/lib/actions/reminders";
import type { JobStatus } from "@/lib/db/schema";
import { nextStatuses, STATUS_LABEL, STATUS_TONE } from "@/lib/jobs";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export function JobStatusControl({
  jobId,
  status,
}: {
  jobId: string;
  status: JobStatus;
}) {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  // The board's Cancel option links here with ?cancel=1, because a
  // cancellation needs a reason and a dropdown cannot ask for one.
  const [cancelOpen, setCancelOpen] = useState(params.get("cancel") === "1");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  /*
   * Delivering a car is the moment the next visit gets booked or lost, so
   * the suggestions are offered right here rather than left for somebody
   * to go and find. Empty means no rule matched — no dialog, no friction.
   */
  const [suggestions, setSuggestions] = useState<SuggestedReminder[]>([]);

  const moves = nextStatuses(status);

  function move(to: JobStatus, withReason?: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", jobId);
      fd.set("status", to);
      if (withReason) fd.set("reason", withReason);

      const result = await changeJobStatus(fd);
      if (!result.ok) {
        if (to === "cancelled") setReasonError(t(result.error));
        else toast.error(t(result.error));
        return;
      }
      setCancelOpen(false);
      toast.success(t("Moved to {0}", t(STATUS_LABEL[to])));
      router.refresh();

      if (to === "delivered") {
        // After the move, not before: the reminders are dated from the
        // delivery, and a failed transition should suggest nothing.
        setSuggestions(await suggestRemindersForJob(jobId));
      }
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
        {t(STATUS_LABEL[status])}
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
            {t(STATUS_LABEL[to])}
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
          {t("Cancel job")}
        </Button>
      ) : null}

      {/* Mounted only once there are suggestions: the dialog seeds its
          editable rows from this prop on first render, so a component that
          mounted empty would stay empty. */}
      {suggestions.length > 0 ? (
        <ReminderConfirmDialog
          jobCardId={jobId}
          suggestions={suggestions}
          open
          onOpenChange={(next) => {
            if (!next) setSuggestions([]);
          }}
        />
      ) : null}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Cancel this job card?")}</DialogTitle>
            <DialogDescription>
              {t("A cancelled job cannot be reopened — you would open a new card instead. The reason is kept with the record.")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="cancel-reason">{t("Reason")}</Label>
            <Textarea
              id="cancel-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("Customer took the car elsewhere")}
              autoFocus
            />
            {reasonError ? (
              <p role="alert" className="text-sm text-destructive">
                {t(reasonError)}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCancelOpen(false)}
            >
              {t("Keep it open")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => move("cancelled", reason)}
            >
              {pending ? t("Cancelling…") : t("Cancel job")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
