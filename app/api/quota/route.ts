import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

export async function GET() {
  const gate = await clientFromSession();
  if (!gate.client || !gate.session) return gate.response;
  try {
    return NextResponse.json({
      accountName: gate.session.accountName,
      quota: await gate.client.resourceQuota(),
    });
  } catch (error) {
    return fail(error);
  }
}
