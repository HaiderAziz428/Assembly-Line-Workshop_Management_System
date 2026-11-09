"use client";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { confirmReminders, type SuggestedReminder } from "@/lib/actions/reminders";
import { REMINDER_TYPE_LABEL } from "@/lib/reminders";
import { useT } from "@/lib/i18n/client";

/**
 * What the workshop is offered when a job is delivered.
 *
 * Offered, not created. The rules know that an oil change is due in 5,000
 * km; the mechanic knows this particular Corolla is a taxi doing 400 km a
 * day and wants it back in two months. Every row can be unticked and every
 * date and reading edited before anything is written.
 */
export function ReminderConfirmDialog({
  jobCardId,
  suggestions,
  open,
  onOpenChange,
}: {
  jobCardId: string;
  suggestions: SuggestedReminder[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState(() =>
    suggestions.map((s) => ({ ...s, chosen: true })),
  );

  function update(index: number, patch: Partial<(typeof rows)[number]>) {
    setRows((current) =>
      current.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  }

  function save() {
    const chosen = rows
      .filter((r) => r.chosen)
      .map((r) => ({
        label: r.label,
        type: r.type,
        dueDate: r.dueDate,
        dueOdometer: r.dueOdometer,
      }));

    startTransition(async () => {
      const result = await confirmReminders(jobCardId, chosen);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      onOpenChange(false);
      toast.success(
        result.data.created === 0 ? t("No reminders added") : result.data.created === 1 ? t("1 reminder added") : t("{0} reminders added", result.data.created),
      );
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Remind this customer later?")}</DialogTitle>
          <DialogDescription>
            {t("Based on what was done on this job. Nothing is sent automatically — these appear on the Reminders screen for someone to act on.")}
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-4">
          {rows.map((row, index) => (
            <li key={row.label} className="rounded-lg border p-3">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={row.chosen}
                  onChange={(e) => update(index, { chosen: e.target.checked })}
                />
                <span>
                  <span className="block font-medium">{t(row.label)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t(REMINDER_TYPE_LABEL[row.type])}
                  </span>
                </span>
              </label>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`due-date-${index}`} className="text-xs">
                    {t("Due date")}
                  </Label>
                  <Input
                    id={`due-date-${index}`}
                    type="date"
                    className="h-10"
                    disabled={!row.chosen}
                    value={row.dueDate ?? ""}
                    onChange={(e) =>
                      update(index, { dueDate: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`due-km-${index}`} className="text-xs">
                    {t("Or at km")}
                  </Label>
                  <Input
                    id={`due-km-${index}`}
                    inputMode="numeric"
                    className="h-10 text-end tabular-nums"
                    disabled={!row.chosen}
                    value={row.dueOdometer ?? ""}
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/,/g, ""));
                      update(index, {
                        dueOdometer: e.target.value.trim() === "" || Number.isNaN(n) ? null : n,
                      });
                    }}
                  />
                </div>
              </div>

              {row.chosen && row.dueDate === null && row.dueOdometer === null ? (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  {t("Give a date or a reading, or untick this one.")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Not now")}
          </Button>
          <Button type="button" disabled={pending} onClick={save}>
            {pending ? t("Saving…") : t("Add reminders")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
