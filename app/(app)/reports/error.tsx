"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/domain/error-state";
import { useT } from "@/lib/i18n/client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();
  useEffect(() => {
    // The server has already logged this; the browser console is where the
    // person on the phone can read it back to whoever is helping them.
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      title={t("Could not build that report")}
      description={t("The underlying figures are fine. Try a shorter period, or try again.")}
      digest={error.digest}
      reset={reset}
    />
  );
}
