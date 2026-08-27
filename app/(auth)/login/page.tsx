import type { Metadata } from "next";

import { LoginForm } from "@/components/domain/login-form";
import { WORKSHOP_LOCATION, WORKSHOP_NAME } from "@/lib/navigation";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-paper">
            {WORKSHOP_NAME}
          </h1>
          <p className="mt-1 text-sm text-paper/60">{WORKSHOP_LOCATION}</p>
        </div>

        <div className="rounded-xl bg-card p-6 shadow-lg">
          <LoginForm nextPath={nextPath} />
        </div>
      </div>
    </main>
  );
}
