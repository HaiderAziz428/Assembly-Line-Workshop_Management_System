import { LogOut } from "lucide-react";

import { GlobalSearch } from "@/components/domain/global-search";
import { LanguageSwitch } from "@/components/domain/language-switch";
import { Wordmark } from "@/components/domain/wordmark";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/actions/auth";
import { formatPKLongDate } from "@/lib/dates";
import type { UserRole } from "@/lib/db/schema";
import { ROLE_LABEL } from "@/lib/permissions";
import { getT } from "@/lib/i18n/server";

/**
 * Workshop name, search, today's date in Asia/Karachi, sign out.
 *
 * Search lives here rather than on one page because the single most important
 * user story starts with someone typing a number, wherever they happen to be.
 */
export async function AppHeader({
  userName,
  role,
}: {
  userName: string;
  role: UserRole;
}) {
  const t = await getT();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="flex items-center gap-3 px-4 py-3 md:px-6">
        <Wordmark size="sm" className="md:hidden" />

        <GlobalSearch className="hidden min-w-0 flex-1 md:block md:max-w-md" />

        <div className="flex flex-1 items-center justify-end gap-3">
          <p className="hidden text-xs text-muted-foreground lg:block">
            {formatPKLongDate()}
          </p>
          <span className="hidden max-w-32 truncate text-sm text-muted-foreground sm:block">
            {userName}
          </span>
          <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
            {t(ROLE_LABEL[role]) ?? t("Staff")}
          </span>
          <LanguageSwitch className="h-10 sm:h-7" />
          <form action={signOutAction}>
            {/* 40px on a phone: size="sm" is h-7, which is a 28px target
                for a thumb on the one control that ends the session. */}
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="h-10 sm:h-7"
              aria-label={t("Sign out")}
            >
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t("Sign out")}</span>
            </Button>
          </form>
        </div>
      </div>

      {/* On a phone the search gets its own full-width row — it is the
          primary action of the whole application, not a header ornament. */}
      <div className="px-4 pb-3 md:hidden">
        <GlobalSearch />
      </div>
    </header>
  );
}
