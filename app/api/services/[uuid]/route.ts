import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

type Context = { params: Promise<{ uuid: string }> };

export async function GET(_request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  const { uuid } = await context.params;
  try {
    return NextResponse.json({ service: await gate.client.getService(uuid) });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  const { uuid } = await context.params;
  try {
    await gate.client.remove(uuid);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
