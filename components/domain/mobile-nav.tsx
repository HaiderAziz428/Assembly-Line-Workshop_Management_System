"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { UserRole } from "@/lib/db/schema";
import { navForRole } from "@/lib/navigation";
import { Wordmark } from "@/components/domain/wordmark";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * Bottom tab bar under 768px. Counter staff use this on a phone, one thumb,
 * so the four highest-traffic destinations are always one tap away and the
 * rest live behind "More".
 */
export function MobileNav({ role }: { role: UserRole }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { primary, secondary } = navForRole(role);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label={t("Primary")}
    >
      <ul className="grid grid-cols-5">
        {primary.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors",
                isActive(item.href)
                  ? "text-sidebar-primary"
                  : "text-sidebar-foreground/70",
              )}
            >
              <item.icon className="size-5" aria-hidden />
              {t(item.label)}
            </Link>
          </li>
        ))}

        <li>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className={cn(
                "flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors",
                secondary.some((i) => isActive(i.href))
                  ? "text-sidebar-primary"
                  : "text-sidebar-foreground/70",
              )}
            >
              <Menu className="size-5" aria-hidden />
              {t("More")}
            </SheetTrigger>
            <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]">
              <SheetHeader>
                <SheetTitle>
                  <Wordmark size="sm" />
                </SheetTitle>
              </SheetHeader>
              <ul className="grid grid-cols-2 gap-2 p-4">
                {secondary.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className="flex min-h-14 items-center gap-3 rounded-lg border border-border px-4 text-sm font-medium"
                    >
                      <item.icon className="size-4" aria-hidden />
                      {t(item.label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
