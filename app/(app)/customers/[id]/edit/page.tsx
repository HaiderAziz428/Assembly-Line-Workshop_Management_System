import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getCurrentUser } from "@/lib/auth-guard";
import { isAdminRole } from "@/lib/permissions";
import { CustomerForm } from "@/components/domain/customer-form";
import { DeleteCustomerButton } from "@/components/domain/delete-customer-button";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCustomer } from "@/lib/actions/customers";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Edit customer") };
}

export default async function EditCustomerPage({
  params,
}: PageProps<"/customers/[id]/edit">) {
  const t = await getT();
  const { id } = await params;
  const record = await getCustomer(id);
  if (!record) notFound();
  const user = await getCurrentUser();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Edit {0}", record.customer.name)} />
      <Card>
        <CardContent>
          <CustomerForm customer={record.customer} />
        </CardContent>
      </Card>

      {isAdminRole(user.role) ? (
      <div className="mt-8 border-t border-border pt-6">
        <p className="mb-3 text-sm text-muted-foreground">
          {t("Removing a customer hides them from lists. Their vehicles and history stay in the database.")}
        </p>
        <DeleteCustomerButton
          id={record.customer.id}
          name={record.customer.name}
          vehicleCount={record.vehicles.length}
        />
      </div>
      ) : null}
    </div>
  );
}
