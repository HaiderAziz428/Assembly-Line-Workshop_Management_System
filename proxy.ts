import NextAuth from "next-auth";

import { authConfig } from "@/lib/auth.config";

/**
 * Protects everything under `(app)/`, redirecting to `/login`.
 *
 * Next 16 renamed the `middleware.ts` convention to `proxy.ts`; this is that
 * file. It runs on the edge, so it uses the provider-free half of the auth
 * config — the session cookie is all it needs to decide whether to let a
 * request through.
 */
const { auth } = NextAuth(authConfig);

/**
 * `/api/invoice/<token>` is deliberately public: the customer opens it on
 * their phone weeks later, and they have no login. The token is the only
 * credential, which is why it is 32 random characters.
 */
const PUBLIC_PATHS = ["/login", "/api/invoice/"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isSignedIn = Boolean(req.auth?.user);
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!isSignedIn && !isPublic) {
    const url = new URL("/login", req.nextUrl.origin);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return Response.redirect(url);
  }

  // Only the login page bounces a signed-in user away. The public invoice
  // link must keep working for staff too — they open it to check what the
  // customer is looking at.
  if (isSignedIn && pathname.startsWith("/login")) {
    return Response.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  return undefined;
});

export const config = {
  /** Everything except Next internals, the auth endpoints and static files. */
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
