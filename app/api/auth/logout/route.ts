import { NextResponse } from "next/server";
import { clientFromSession } from "@/lib/http";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export async function POST() {
  const gate = await clientFromSession();
  if (gate.client) {
    await gate.client.logout();
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
  return response;
}
