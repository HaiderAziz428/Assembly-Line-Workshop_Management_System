import type { Metadata } from "next";

import { PageHeader } from "@/components/domain/page-header";
import { PhasePlaceholder } from "@/components/domain/phase-placeholder";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <>
      <PageHeader title="Settings" description="Workshop details and preferences." />
      <PhasePlaceholder phase="Phase 6" />
    </>
  );
}
