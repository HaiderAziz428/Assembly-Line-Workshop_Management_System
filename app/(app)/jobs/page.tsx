import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Jobs" };

export default function Page() {
  return (
    <>
      <PageHeader title="Jobs" description="Job cards on the shop floor." />
      <PhasePlaceholder phase="Phase 2" />
    </>
  );
}
