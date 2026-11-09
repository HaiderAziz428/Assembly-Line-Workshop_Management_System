import type { Metadata } from "next";

import { ChangePasswordForm } from "@/components/domain/change-password-form";
import { PageHeader } from "@/components/domain/page-header";
import { SettingsCard } from "@/components/domain/settings-card";
import { getCurrentUser } from "@/lib/auth-guard";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("My account") };
}

export default async function AccountPage() {
  const t = await getT();
  const user = await getCurrentUser();

  return (
    <>
      <PageHeader title={t("My account")} description={user.email} />
      <SettingsCard
        id="password"
        title={t("Password")}
        description={t("The password for {0}'s sign-in.", user.name)}
      >
        <ChangePasswordForm />
      </SettingsCard>
    </>
  );
}
