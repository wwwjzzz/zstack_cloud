import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

export async function GET() {
  const gate = await clientFromSession();
  if (!gate.session || !gate.client) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
  }
  try {
    return NextResponse.json(await gate.client.adminDirectory());
  } catch (error) {
    return fail(error);
  }
}
