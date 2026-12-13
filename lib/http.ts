import { NextResponse } from "next/server";
import { SESSION_COOKIE, readSession, sessionCookieOptions } from "./session";
import { ZStackClient, ZStackError, ZStackPending } from "./zstack";
import type { PortalSession } from "./types";

export async function clientFromSession(): Promise<
  | { session: PortalSession; client: ZStackClient; response: null }
  | { session: null; client: null; response: NextResponse }
> {
  const session = await readSession();
  if (!session) {
    return {
      session: null,
      client: null,
      response: NextResponse.json({ error: "Требуется вход" }, { status: 401 }),
    };
  }
  return {
    session,
    client: new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid),
    response: null,
  };
}

export function fail(error: unknown): NextResponse {
  if (error instanceof ZStackPending) {
    return NextResponse.json({ pending: true, error: error.message }, { status: 202 });
  }
  if (error instanceof ZStackError) {
    const status = error.status === 401 || error.status === 403 ? error.status : error.status >= 500 ? 502 : 400;
    const response = NextResponse.json({ error: error.message }, { status });
    if (error.code === "ID.1001") {
      response.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
    }
    return response;
  }
  const message = error instanceof Error ? error.message : "Не удалось выполнить запрос";
  return NextResponse.json({ error: message }, { status: 502 });
}
