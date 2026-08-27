import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CustomerForm } from "@/components/domain/customer-form";
import { DeleteCustomerButton } from "@/components/domain/delete-customer-button";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCustomer } from "@/lib/actions/customers";

export const metadata: Metadata = { title: "Edit customer" };

export default async function EditCustomerPage({
  params,
}: PageProps<"/customers/[id]/edit">) {
  const { id } = await params;
  const record = await getCustomer(id);
  if (!record) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`Edit ${record.customer.name}`} />
      <Card>
        <CardContent>
          <CustomerForm customer={record.customer} />
        </CardContent>
      </Card>

      <div className="mt-8 border-t border-border pt-6">
        <p className="mb-3 text-sm text-muted-foreground">
          Removing a customer hides them from lists. Their vehicles and history
          stay in the database.
        </p>
        <DeleteCustomerButton
          id={record.customer.id}
          name={record.customer.name}
          vehicleCount={record.vehicles.length}
        />
      </div>
    </div>
  );
}
