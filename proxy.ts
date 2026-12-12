import { NextResponse, type NextRequest } from "next/server";
import { openSession } from "@/lib/session-crypto";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  let session = null;
  try {
    session = openSession(request.cookies.get("zstack_session")?.value);
  } catch {
    session = null;
  }

  if (!session && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (session?.role === "admin" && (pathname === "/" || pathname.startsWith("/catalog") || pathname.startsWith("/services") || pathname.startsWith("/deploy"))) {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  if (session && session.role !== "admin" && pathname.startsWith("/admin")) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (session && pathname === "/login") {
    return NextResponse.redirect(new URL(session.role === "admin" ? "/admin" : "/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
