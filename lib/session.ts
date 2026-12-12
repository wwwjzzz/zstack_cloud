import { cookies } from "next/headers";
import { openSession, sealSession } from "./session-crypto";
import type { PortalSession } from "./types";

export const SESSION_COOKIE = "zstack_session";

export function sessionCookieOptions(maxAge = 60 * 60 * 2) {
  return {
    httpOnly: true,
    secure: process.env.SESSION_COOKIE_SECURE === "true",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function readSession(): Promise<PortalSession | null> {
  const store = await cookies();
  return openSession(store.get(SESSION_COOKIE)?.value);
}

export function seal(session: PortalSession): string {
  return sealSession(session);
}
