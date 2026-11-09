import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { ReminderRow } from "@/components/domain/reminder-row";
import { Card } from "@/components/ui/card";
import { listReminders, type ReminderRow as Row } from "@/lib/actions/reminders";
import { todayPK } from "@/lib/periods";
import { BUCKET_LABEL, type ReminderBucket } from "@/lib/reminders";
import { getSettings } from "@/lib/settings-db";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Reminders") };
}

/** Due-ness is relative to today, so this must never be cached. */
export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const t = await getT();
  const [{ overdue, due, upcoming, truncated }, settings] = await Promise.all([
    listReminders(),
    getSettings(),
  ]);

  const today = todayPK();
  const total = overdue.length + due.length + upcoming.length;

  const groups: { bucket: ReminderBucket; rows: Row[]; hint: string }[] = [
    {
      bucket: "overdue",
      rows: overdue,
      hint: "Past the date. These are the ones drifting to another workshop.",
    },
    {
      bucket: "due",
      rows: due,
      hint: "Due now, or before the month is out.",
    },
    {
      bucket: "upcoming",
      rows: upcoming,
      hint: "Nothing to do yet — here so nothing arrives as a surprise.",
    },
  ];

  return (
    <>
      <PageHeader
        title={t("Reminders")}
        description={
          total === 0 ? t("Nothing outstanding.") : t("{0} to contact, {1} coming up.", overdue.length + due.length, upcoming.length)
        }
      />

      {/* Said once, plainly, so nobody waits for messages that never send. */}
      <p className="mb-6 text-sm text-muted-foreground">
        {t("Nothing here is sent automatically. Tap WhatsApp to open the message with the customer’s details already filled in, then send it yourself.")}
      </p>

      {truncated ? (
        <p className="mb-4 rounded-lg border border-amber-400 px-4 py-2 text-sm">
          {t("Showing the {0} soonest. There are more open reminders than fit on one screen — clear some of the overdue ones and the rest will appear.", total.toLocaleString("en-PK"))}
        </p>
      ) : null}

      {total === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {t("No open reminders. They are raised when a job card is delivered, and can be added by hand from any vehicle.")}
        </Card>
      ) : (
        <div className="space-y-8">
          {groups.map((group) =>
            group.rows.length === 0 ? null : (
              <section key={group.bucket}>
                <h2 className="text-sm font-semibold">
                  {t(BUCKET_LABEL[group.bucket])}
                  <span className="ms-2 font-normal text-muted-foreground tabular-nums">
                    {group.rows.length}
                  </span>
                </h2>
                <p className="mb-2 text-xs text-muted-foreground">{t(group.hint)}</p>

                <Card className="overflow-hidden p-0">
                  <ul className="divide-y divide-border">
                    {group.rows.map((row) => (
                      <ReminderRow
                        key={row.id}
                        row={row}
                        today={today}
                        workshopName={settings.workshopName}
                        workshopPhone={settings.workshopPhone}
                      />
                    ))}
                  </ul>
                </Card>
              </section>
            ),
          )}
        </div>
      )}
    </>
  );
}
