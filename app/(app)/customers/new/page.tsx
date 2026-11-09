import type { Metadata } from "next";

import { CustomerForm } from "@/components/domain/customer-form";
import { PageHeader } from "@/components/domain/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { isValidPKMobile } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Add customer") };
}

export default async function NewCustomerPage({
  searchParams,
}: PageProps<"/customers/new">) {
  const t = await getT();
  const { q } = await searchParams;
  const prefill = typeof q === "string" ? q.trim() : "";

  // Arriving from a search that found nothing: if what they typed was a phone
  // number it belongs in the phone field, otherwise it is a name.
  const looksLikePhone = prefill !== "" && isValidPKMobile(prefill);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t("Add customer")}
        description={t("Name and phone are all that is required.")}
      />
      <Card>
        <CardContent>
          <CustomerForm
            defaultName={looksLikePhone ? "" : prefill}
            defaultPhone={looksLikePhone ? prefill : ""}
          />
        </CardContent>
      </Card>
    </div>
  );
}
