import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Search" };

export default function Page() {
  return (
    <>
      <PageHeader title="Search" description="A phone number or a registration plate finds the car and everything ever done to it." />
      <PhasePlaceholder phase="Phase 1" />
    </>
  );
}
