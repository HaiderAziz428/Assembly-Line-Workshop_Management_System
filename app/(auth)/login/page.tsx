import type { Metadata } from "next";

import { LanguageSwitch } from "@/components/domain/language-switch";
import { LoginForm } from "@/components/domain/login-form";
import { Wordmark } from "@/components/domain/wordmark";
import { WORKSHOP_LOCATION } from "@/lib/navigation";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Sign in") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const t = await getT();
  const { next, expired } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-4 flex justify-end">
          <LanguageSwitch className="h-10" />
        </div>

        <div className="mb-8 flex flex-col items-center text-center text-paper">
          <Wordmark />
          <p className="mt-4 text-xs text-paper/50">{WORKSHOP_LOCATION}</p>
        </div>

        <div className="rounded-xl bg-card p-6 shadow-lg">
          {expired ? (
            <p
              role="status"
              className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
            >
              {t("Your session has ended. Please sign in again.")}
            </p>
          ) : null}
          <LoginForm nextPath={nextPath} />
        </div>
      </div>
    </main>
  );
}
