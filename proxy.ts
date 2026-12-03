import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/study",
  "/quizzes",
  "/flashcards",
  "/focus",
  "/revision",
  "/analytics",
  "/achievements",
  "/companion",
  "/profile",
  "/settings",
  "/data",
];

function hasSessionCookie(request: NextRequest) {
  return Boolean(
    request.cookies.get("better-auth.session_token") ??
      request.cookies.get("__Secure-better-auth.session_token"),
  );
}

/**
 * Fast, cookie-only gate for the authenticated area. It avoids rendering the
 * app shell for signed-out visitors. The authoritative check (a real session
 * lookup) still happens in `src/app/(app)/layout.tsx` and every API route.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/sign-in";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/study/:path*",
    "/quizzes/:path*",
    "/flashcards/:path*",
    "/focus/:path*",
    "/revision/:path*",
    "/analytics/:path*",
    "/achievements/:path*",
    "/companion/:path*",
    "/profile/:path*",
    "/settings/:path*",
    "/data/:path*",
  ],
};
