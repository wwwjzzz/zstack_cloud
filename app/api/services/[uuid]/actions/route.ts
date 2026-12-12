import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

type Context = { params: Promise<{ uuid: string }> };

export async function POST(request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  const { uuid } = await context.params;
  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  if (!body || (body.action !== "start" && body.action !== "stop")) {
    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  }
  try {
    await gate.client.act(uuid, body.action);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
