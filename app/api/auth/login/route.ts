import { NextResponse } from "next/server";
import { fail } from "@/lib/http";
import { SESSION_COOKIE, seal, sessionCookieOptions } from "@/lib/session";
import { ZStackClient } from "@/lib/zstack";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    endpoint?: unknown;
    accountName?: unknown;
    password?: unknown;
  } | null;

  if (!body || typeof body.endpoint !== "string" || typeof body.accountName !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "Заполните адрес, учётную запись и пароль" }, { status: 400 });
  }

  try {
    const session = await ZStackClient.login(body.endpoint, body.accountName, body.password);
    const response = NextResponse.json({
      accountName: session.accountName,
      endpoint: session.endpoint,
      role: session.role,
    });
    response.cookies.set(SESSION_COOKIE, seal(session), sessionCookieOptions());
    return response;
  } catch (error) {
    return fail(error);
  }
}
