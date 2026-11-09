"use server";

import { AuthError } from "next-auth";

import { signIn, signOut } from "@/lib/auth";
import { credentialsSchema } from "@/lib/validation/auth";

export type LoginState = { error?: string };

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details" };
  }

  const next = formData.get("next");
  const redirectTo =
    // Browsers read "/\evil.com" as "//evil.com", so both are refused.
    typeof next === "string" && /^\/(?![/\\])/.test(next)
      ? next
      : "/dashboard";

  try {
    await signIn("credentials", { ...parsed.data, redirectTo });
  } catch (err) {
    // signIn throws a redirect on success; only AuthError is a real failure.
    if (err instanceof AuthError) {
      return { error: "Email or password is not correct" };
    }
    throw err;
  }

  return {};
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
