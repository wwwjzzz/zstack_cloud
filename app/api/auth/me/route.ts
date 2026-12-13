import { NextResponse } from "next/server";
import { clientFromSession } from "@/lib/http";

export async function GET() {
  const gate = await clientFromSession();
  if (!gate.session) return gate.response;
  return NextResponse.json({
    accountName: gate.session.accountName,
    endpoint: gate.session.endpoint,
    role: gate.session.role,
    loginMethod: gate.session.loginMethod,
    domain: gate.session.domain ?? null,
  });
}
