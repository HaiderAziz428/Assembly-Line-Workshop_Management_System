import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/actions/auth";
import { formatPKLongDate } from "@/lib/dates";
import { WORKSHOP_NAME } from "@/lib/navigation";

/** Workshop name, today's date in Asia/Karachi, sign out. */
export function AppHeader({ userName }: { userName: string }) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-card px-4 py-3 md:px-6">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold md:hidden">{WORKSHOP_NAME}</p>
        <p className="truncate text-xs text-muted-foreground md:text-sm">
          {formatPKLongDate()}
        </p>
      </div>

      <span className="hidden max-w-40 truncate text-sm text-muted-foreground sm:block">
        {userName}
      </span>

      <form action={signOutAction}>
        <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
          <LogOut className="size-4" aria-hidden />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </form>
    </header>
  );
}
