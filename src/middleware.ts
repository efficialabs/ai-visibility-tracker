import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, userForToken } from "@/lib/auth/core";

/**
 * Every page, export and server action needs a signed-in, active user.
 * Runs on the Node.js runtime so it can check the session in SQLite on each request:
 * a disabled user or a revoked session is locked out immediately, not when a cookie expires.
 */
export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/|brand/|favicon|icon\\.svg|robots\\.txt).*)"],
};

const PUBLIC = ["/login"];
const PASSWORD_PAGE = "/settings/account";

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const user = userForToken(req.cookies.get(SESSION_COOKIE)?.value);
  const isPublic = PUBLIC.includes(pathname);

  if (!user) {
    if (isPublic) return NextResponse.next();
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in to use this endpoint." }, { status: 401 });
    const login = new URL("/login", req.url);
    if (pathname !== "/") login.searchParams.set("next", pathname + search);
    const res = NextResponse.redirect(login);
    if (req.cookies.get(SESSION_COOKIE)) res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (isPublic) return NextResponse.redirect(new URL("/", req.url));

  // A one-time password must be replaced before anything else.
  if (user.mustChangePassword && pathname !== PASSWORD_PAGE) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Choose a new password first." }, { status: 403 });
    return NextResponse.redirect(new URL(`${PASSWORD_PAGE}?first=1`, req.url));
  }

  return NextResponse.next();
}
