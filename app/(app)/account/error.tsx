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
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      title={t("Could not load your account")}
      description={t("Nothing was changed. Try again.")}
      digest={error.digest}
      reset={reset}
    />
  );
}
