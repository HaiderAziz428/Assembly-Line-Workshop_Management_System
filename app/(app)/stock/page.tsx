import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Stock" };

export default function Page() {
  return (
    <>
      <PageHeader title="Stock" description="Shelf consumables and reorder flags." />
      <PhasePlaceholder phase="Phase 4" />
    </>
  );
}
