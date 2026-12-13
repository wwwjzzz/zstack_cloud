import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";
import type { ServiceResize } from "@/lib/types";

type Context = { params: Promise<{ uuid: string }> };

export async function POST(request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  const { uuid } = await context.params;
  const body = (await request.json().catch(() => null)) as
    | ({ action?: unknown; l3NetworkUuid?: unknown } & ServiceResize)
    | null;
  if (!body?.action) {
    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  }
  if (body.action === "detach-nic") {
    if (typeof body.l3NetworkUuid !== "string") {
      return NextResponse.json({ error: "Укажите сеть" }, { status: 400 });
    }
    try {
      const service = await gate.client.detachNic(uuid, body.l3NetworkUuid);
      return NextResponse.json({ ok: true, service });
    } catch (error) {
      return fail(error);
    }
  }
  if (body.action === "attach-nic") {
    if (typeof body.l3NetworkUuid !== "string") {
      return NextResponse.json({ error: "Укажите сеть" }, { status: 400 });
    }
    try {
      const service = await gate.client.attachNic(uuid, body.l3NetworkUuid);
      return NextResponse.json({ ok: true, service });
    } catch (error) {
      return fail(error);
    }
  }
  if (body.action === "resize") {
    const { action: _action, ...resize } = body;
    try {
      const service = await gate.client.resize(uuid, resize);
      return NextResponse.json({ ok: true, service });
    } catch (error) {
      return fail(error);
    }
  }
  if (body.action !== "start" && body.action !== "stop") {
    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  }
  try {
    await gate.client.act(uuid, body.action);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
