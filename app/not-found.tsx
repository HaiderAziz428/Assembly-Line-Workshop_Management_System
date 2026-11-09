import Link from "next/link";
import { getT } from "@/lib/i18n/server";

/**
 * A URL that matches nothing at all. Its own page rather than the app
 * shell's, because an unmatched path may not be inside the shell.
 */
export default async function NotFound() {
  const t = await getT();
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-lg font-semibold">{t("That page does not exist")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("The link may be out of date, or the record it pointed at may have been deleted.")}
        </p>
        <Link
          href="/dashboard"
          className="inline-block text-sm underline underline-offset-4"
        >
          {t("Back to the dashboard")}
        </Link>
      </div>
    </main>
  );
}
