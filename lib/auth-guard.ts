import { auth } from "@/lib/auth";

export class UnauthenticatedError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "UnauthenticatedError";
  }
}

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: string;
};

/**
 * Throws if the caller is not signed in. Call this at the top of every Server
 * Action from Phase 1 onward — middleware protects pages, not actions.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const session = await auth();
  const user = session?.user;

  if (!user?.id || !user.email) throw new UnauthenticatedError();

  return {
    id: user.id,
    email: user.email,
    name: user.name ?? user.email,
    role: user.role ?? "owner",
  };
}
