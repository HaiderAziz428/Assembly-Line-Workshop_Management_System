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
      {/*
        * Keyboard users land here first. Without it, reaching the job card
        * form means tabbing through the whole sidebar on every page — which
        * is how "keyboard accessible" ends up technically true and
        * practically unusable.
        */}
      <a
        href="#main"
        className="sr-only rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>

      <AppSidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader userName={userName} />
        {/* Bottom padding clears the mobile tab bar. */}
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 pt-4 pb-24 md:px-6 md:pb-8"
        >
          {children}
        </main>
      </div>

      <MobileNav />
    </div>
  );
}
