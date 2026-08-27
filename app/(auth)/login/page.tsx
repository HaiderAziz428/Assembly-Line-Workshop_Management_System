import type { Metadata } from "next";

import { LoginForm } from "@/components/domain/login-form";
import { Wordmark } from "@/components/domain/wordmark";
import { WORKSHOP_LOCATION } from "@/lib/navigation";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center text-paper">
          <Wordmark />
          <p className="mt-4 text-xs text-paper/50">{WORKSHOP_LOCATION}</p>
        </div>

        <div className="rounded-xl bg-card p-6 shadow-lg">
          <LoginForm nextPath={nextPath} />
        </div>
      </div>
    </main>
  );
}
