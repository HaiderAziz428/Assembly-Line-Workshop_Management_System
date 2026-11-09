"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/client";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "@/lib/i18n/config";

/**
 * Always labelled in the language it switches TO, in that language's own
 * script, so someone who cannot read the current screen can still find it.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const router = useRouter();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const next = locale === "ur" ? "en" : "ur";

  function toggle() {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={toggle}
      disabled={pending}
      lang={next}
      aria-label={next === "ur" ? "اردو میں دیکھیں" : "View in English"}
    >
      <Languages className="size-4" aria-hidden />
      {next === "ur" ? "اردو" : "English"}
    </Button>
  );
}
