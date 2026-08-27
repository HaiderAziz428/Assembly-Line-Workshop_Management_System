import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ChangePasswordForm } from "@/components/domain/change-password-form";
import { ExpenseCategoriesForm } from "@/components/domain/expense-categories-form";
import { InvoiceSettingsForm } from "@/components/domain/invoice-settings-form";
import { PageHeader } from "@/components/domain/page-header";
import { ReminderRulesEditor } from "@/components/domain/reminder-rules-editor";
import { SettingsCard } from "@/components/domain/settings-card";
import { WorkshopSettingsForm } from "@/components/domain/workshop-settings-form";
import { Button } from "@/components/ui/button";
import { getReminderRules, getSettings } from "@/lib/settings-db";

export const metadata: Metadata = { title: "Settings" };

/** Settings are read fresh here — a stale value on this screen is a lie. */
export const dynamic = "force-dynamic";

export default async function Page() {
  const [settings, rules] = await Promise.all([getSettings(), getReminderRules()]);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Workshop details, invoice numbering, reminder rules and your password."
      />

      <div className="space-y-6">
        <SettingsCard
          id="workshop"
          title="Workshop"
          description="Printed on every invoice, the PDF, and the link you send customers."
        >
          <WorkshopSettingsForm settings={settings} />
        </SettingsCard>

        <SettingsCard
          id="invoices"
          title="Invoices"
          description="Numbering, default tax and the note at the foot of the page."
        >
          <InvoiceSettingsForm settings={settings} />
        </SettingsCard>

        <SettingsCard
          id="reminders"
          title="Reminder rules"
          description="What a delivered job offers to remind the customer about later."
        >
          <ReminderRulesEditor rules={rules} />
        </SettingsCard>

        <SettingsCard
          id="categories"
          title="Expense categories"
          description="The list the expense form offers. Kept curated so reports group cleanly."
        >
          <ExpenseCategoriesForm categories={settings.expenseCategories} />
        </SettingsCard>

        <SettingsCard
          id="export"
          title="Export everything"
          description="Every table as CSV in one ZIP — your data, in a format that outlives this app."
        >
          <div className="space-y-3">
            <Button
              size="lg"
              variant="outline"
              className="h-11"
              render={<Link href="/settings/export" prefetch={false} />}
            >
              <Download className="size-4" aria-hidden="true" />
              Download ZIP
            </Button>
            <p className="text-xs text-muted-foreground">
              This is a copy, not a backup. The backup is{" "}
              <code className="rounded bg-muted px-1 py-0.5">npm run backup</code>{" "}
              — see the README, including how to check a backup actually
              restores.
            </p>
          </div>
        </SettingsCard>

        <SettingsCard
          id="password"
          title="Password"
          description="The single login the whole workshop shares."
        >
          <ChangePasswordForm />
        </SettingsCard>
      </div>
    </>
  );
}
