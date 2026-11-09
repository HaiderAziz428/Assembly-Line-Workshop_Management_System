"use client";

import { AlertTriangle, Check, Clock, MessageCircle, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  completeReminder,
  dismissReminder,
  snoozeReminder,
  type ReminderRow as Row,
} from "@/lib/actions/reminders";
import { formatPhone, formatReg } from "@/lib/phone";
import {
  describeDue,
  reminderMessage,
  reminderWhatsAppUrl,
  SNOOZE_DAYS,
} from "@/lib/reminders";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * One line of the reminder list.
 *
 * The WhatsApp button is a plain link to wa.me, which opens the app with
 * the message already typed. Nothing is sent by this system: automated
 * messaging needs a WhatsApp Business account, costs money per message,
 * and gets the workshop's number reported as spam. A person reads the
 * list and taps send.
 */
export function ReminderRow({
  row,
  today,
  workshopName,
  workshopPhone,
}: {
  row: Row;
  today: string;
  workshopName: string;
  workshopPhone: string;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const message = reminderMessage({
    customerName: row.customerName,
    make: row.make,
    model: row.model,
    registration: row.registration,
    label: row.label,
    workshopName,
    workshopPhone,
  });

  function act(
    fn: (id: string) => Promise<{ ok: boolean; error?: string }>,
    done: string,
  ) {
    startTransition(async () => {
      const result = await fn(row.id);
      if (!result.ok) {
        toast.error(t(result.error ?? "That did not work"));
        return;
      }
      toast.success(done);
      router.refresh();
    });
  }

  const overdue = row.bucket === "overdue";

  /*
   * size="sm" is h-7 — 28px. That is fine under a mouse and too small for a
   * thumb, and this screen is used standing at the counter on a phone. 40px
   * on small screens, back to compact once there is room for a pointer.
   */
  const action = "h-10 sm:h-8";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/vehicles/${row.vehicleId}`}
            className="font-medium tabular-nums hover:underline"
          >
            {formatReg(row.registration)}
          </Link>
          <span className="text-sm text-muted-foreground">
            {[row.make, row.model].filter(Boolean).join(" ") || "—"}
          </span>
        </div>

        <div className="mt-0.5 text-sm">
          {t(row.label)}
          <span className="text-muted-foreground">
            {" · "}
            <Link href={`/customers/${row.customerId}`} className="hover:underline">
              {row.customerName}
            </Link>
            {" · "}
            {formatPhone(row.customerPhone)}
          </span>
        </div>

        <div
          className={cn(
            "mt-0.5 flex items-center gap-1.5 text-xs",
            overdue ? "font-medium text-destructive" : "text-muted-foreground",
          )}
        >
          {/* Colour is never the only signal — the icon and the words say
              "overdue" for anyone who cannot tell amber from grey. */}
          {overdue ? (
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {describeDue(
              { dueDate: row.dueDate, dueOdometer: row.dueOdometer },
              today,
            )}
            {row.dueDate !== null && row.dueOdometer !== null ? t(" · or at {0} km", row.dueOdometer.toLocaleString("en-PK")) : ""}
            {row.latestOdometerKm !== null ? t(" · last seen at {0} km", row.latestOdometerKm.toLocaleString("en-PK")) : ""}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          className={action}
          render={
            <a
              href={reminderWhatsAppUrl(row.customerPhone, message)}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          {t("WhatsApp")}
        </Button>

        <Button
          size="sm"
          variant="outline"
          className={action}
          disabled={pending}
          onClick={() => act(completeReminder, t("{0} marked done", row.label))}
        >
          <Check className="size-4" aria-hidden="true" />
          {t("Done")}
        </Button>

        <Button
          size="sm"
          variant="ghost"
          className={action}
          disabled={pending}
          onClick={() =>
            act(snoozeReminder, t("Snoozed for {0} days", SNOOZE_DAYS))
          }
        >
          {t("Snooze")}
        </Button>

        <Button
          size="sm"
          variant="ghost"
          className={`${action} text-muted-foreground`}
          disabled={pending}
          onClick={() => act(dismissReminder, t("Dismissed {0}", row.label))}
        >
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t("Dismiss")}</span>
        </Button>
      </div>
    </li>
  );
}
