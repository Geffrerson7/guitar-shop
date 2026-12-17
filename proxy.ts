import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (
    request.method === "GET" &&
    request.nextUrl.pathname !== "/admin/acceso" &&
    !getSessionCookie(request)
  ) {
    return NextResponse.redirect(new URL("/admin/acceso", request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: "/admin/:path*" };
