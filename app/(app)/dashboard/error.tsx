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
      title={t("The dashboard could not load")}
      description={t("The figures behind it are fine — this is the screen, not your data.")}
      digest={error.digest}
      reset={reset}
    />
  );
}
