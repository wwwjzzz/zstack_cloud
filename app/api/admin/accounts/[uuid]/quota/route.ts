import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";
import type { AccountQuotaInput } from "@/lib/types";

type Context = { params: Promise<{ uuid: string }> };

export async function PUT(request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.session || !gate.client) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as Partial<AccountQuotaInput> | null;
  if (!body || !("cpu" in body) || !("memoryGiB" in body) || !("diskGiB" in body) || !("cephGiB" in body)) {
    return NextResponse.json({ error: "Укажите квоты CPU, памяти, диска и Ceph" }, { status: 400 });
  }
  const { uuid } = await context.params;
  try {
    await gate.client.updateAccountQuota(uuid, {
      cpu: body.cpu ?? null,
      memoryGiB: body.memoryGiB ?? null,
      diskGiB: body.diskGiB ?? null,
      cephGiB: body.cephGiB ?? null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
