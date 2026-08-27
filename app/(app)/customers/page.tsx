import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return (
    <>
      <PageHeader title="Customers" description="Customer records and vehicle ownership history." />
      <PhasePlaceholder phase="Phase 1" />
    </>
  );
}
