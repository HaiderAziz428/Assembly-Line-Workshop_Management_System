import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Invoices" };

export default function Page() {
  return (
    <>
      <PageHeader title="Invoices" description="Issued invoices, payments and receivables." />
      <PhasePlaceholder phase="Phase 3" />
    </>
  );
}
