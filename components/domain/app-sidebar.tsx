"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Wordmark } from "@/components/domain/wordmark";
import type { UserRole } from "@/lib/db/schema";
import { navForRole } from "@/lib/navigation";
import { homePathFor } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/** Desktop navigation. Hidden under 768px, where the bottom bar takes over. */
export function AppSidebar({ role }: { role: UserRole }) {
  const t = useT();
  const pathname = usePathname();
  const { items } = navForRole(role);

  return (
    <aside className="hidden w-60 shrink-0 flex-col border-e border-sidebar-border bg-sidebar md:flex">
      <div className="border-b border-sidebar-border px-5 py-5">
        <Link href={homePathFor(role)} className="block text-sidebar-accent-foreground">
          <Wordmark />
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
              )}
            >
              <item.icon className="size-4" aria-hidden />
              {t(item.label)}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
