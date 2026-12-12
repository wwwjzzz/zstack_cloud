import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

export async function GET() {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  try {
    return NextResponse.json(await gate.client.listCatalog());
  } catch (error) {
    return fail(error);
  }
}
