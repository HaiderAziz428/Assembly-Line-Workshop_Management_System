import NextAuth from "next-auth";

import { authConfig } from "@/lib/auth.config";
import { homePathFor, isAdminOnlyPath, isAdminRole } from "@/lib/permissions";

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

  const role = req.auth?.user?.role;

  // Only the login page bounces a signed-in user away. The public invoice
  // link must keep working for staff too — they open it to check what the
  // customer is looking at.
  //
  // `expired` is the server saying this cookie no longer counts: the account
  // was removed or its password changed. Bouncing that visit away would loop
  // forever between here and the app layout.
  if (
    isSignedIn &&
    pathname.startsWith("/login") &&
    !req.nextUrl.searchParams.has("expired")
  ) {
    return Response.redirect(new URL(homePathFor(role), req.nextUrl.origin));
  }

  // A convenience using the role in the cookie. The pages and actions check
  // the database themselves.
  if (isSignedIn && !isAdminRole(role) && isAdminOnlyPath(pathname)) {
    return Response.redirect(new URL(homePathFor(role), req.nextUrl.origin));
  }

  return undefined;
});

export const config = {
  /**
   * Everything except Next internals, the auth endpoints and static files.
   * The web app manifest is excluded because browsers fetch it without
   * cookies; redirecting it to /login breaks "Add to Home Screen".
   */
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
