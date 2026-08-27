"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV_ITEMS, WORKSHOP_LOCATION, WORKSHOP_NAME } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** Desktop navigation. Hidden under 768px, where the bottom bar takes over. */
export function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
      <div className="border-b border-sidebar-border px-5 py-5">
        <Link href="/dashboard" className="block">
          <span className="block text-base font-semibold text-sidebar-accent-foreground">
            {WORKSHOP_NAME}
          </span>
          <span className="mt-0.5 block text-xs text-sidebar-foreground/60">
            {WORKSHOP_LOCATION}
          </span>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {NAV_ITEMS.map((item) => {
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
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
