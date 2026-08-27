import { redirect } from "next/navigation";

import { AppHeader } from "@/components/domain/app-header";
import { AppSidebar } from "@/components/domain/app-sidebar";
import { MobileNav } from "@/components/domain/mobile-nav";
import { auth } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const userName = session.user.name ?? session.user.email ?? "Signed in";

  return (
    <div className="flex min-h-dvh">
      <AppSidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader userName={userName} />
        {/* Bottom padding clears the mobile tab bar. */}
        <main className="flex-1 px-4 pt-4 pb-24 md:px-6 md:pb-8">{children}</main>
      </div>

      <MobileNav />
    </div>
  );
}
