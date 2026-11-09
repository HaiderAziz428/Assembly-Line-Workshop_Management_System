"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

/**
 * What a person at the counter sees when something breaks.
 *
 * No stack trace, no error message from Postgres, no "Cannot read
 * properties of undefined". The person holding a customer's keys cannot
 * act on any of that; they need to know it was not their fault, that
 * nothing was lost, and which button to press.
 *
 * The digest is shown because it is the one thing that helps afterwards —
 * it is a hash, it leaks nothing, and it is what makes the server log
 * findable when somebody asks what went wrong on Tuesday.
 */
export function ErrorState({
  title,
  description,
  digest,
  reset,
}: {
  title?: string;
  description?: string;
  digest?: string;
  reset?: () => void;
}) {
  const t = useT();
  return (
    <Card className="mx-auto max-w-lg">
      <CardContent className="space-y-4 py-8 text-center">
        <AlertTriangle
          className="mx-auto size-8 text-muted-foreground"
          aria-hidden="true"
        />

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">{title ?? t("Something went wrong")}</h1>
          <p className="text-sm text-muted-foreground">
            {description ?? t("Nothing you typed has been lost. Try again — if it keeps happening, note the code below.")}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {reset ? (
            <Button type="button" onClick={reset}>
              <RotateCw className="size-4" aria-hidden="true" />
              {t("Try again")}
            </Button>
          ) : null}
          <Button variant="outline" render={<Link href="/dashboard" />}>
            {t("Back to dashboard")}
          </Button>
        </div>

        {digest ? (
          <p className="text-xs text-muted-foreground">
            {rich(t("Reference {0}"), <code className="rounded bg-muted px-1 py-0.5 tabular-nums">
              {digest}
            </code>)}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
