import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { SettingsCard } from "@/components/domain/settings-card";
import { AddEmployeeForm, StaffList } from "@/components/domain/staff-manager";
import { Card } from "@/components/ui/card";
import { listStaff } from "@/lib/actions/staff";
import { requireAdminPage } from "@/lib/auth-guard";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Staff") };
}

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const t = await getT();
  await requireAdminPage();
  const staff = await listStaff();

  return (
    <>
      <PageHeader
        title={t("Staff")}
        description={t("Who can sign in, and a separate login for each employee.")}
      />

      <div className="space-y-6">
        <Card className="overflow-hidden p-0">
          <StaffList staff={staff} />
        </Card>

        <SettingsCard
          id="add"
          title={t("Add an employee")}
          description={t("They can open job cards, add work and parts, manage customers and vehicles, issue the invoice for a job and record its payment.")}
        >
          <AddEmployeeForm />
          <p className="mt-4 text-xs text-muted-foreground">
            {t("Employees cannot see the dashboard, reports, expenses, stock, the invoice list, part costs, margin, or these settings. They cannot void invoices or delete records.")}
          </p>
        </SettingsCard>
      </div>
    </>
  );
}
