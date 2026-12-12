import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";
import type { DeployInput, ServiceKind } from "@/lib/types";

export async function GET() {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  try {
    const services = await gate.client.listServices();
    return NextResponse.json({ services });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const gate = await clientFromSession();
  if (!gate.client) return gate.response;
  const body = (await request.json().catch(() => null)) as Partial<DeployInput> | null;
  if (!body || (body.kind !== "vm" && body.kind !== "vm-disk")) {
    return NextResponse.json({ error: "Неизвестная услуга" }, { status: 400 });
  }
  const kind: ServiceKind = body.kind;
  if (
    typeof body.name !== "string" ||
    typeof body.imageUuid !== "string" ||
    typeof body.l3NetworkUuid !== "string" ||
    typeof body.cpuNum !== "number" ||
    typeof body.memoryGiB !== "number" ||
    typeof body.diskGiB !== "number"
  ) {
    return NextResponse.json({ error: "Заполните параметры сервера" }, { status: 400 });
  }

  try {
    const service = await gate.client.deploy({
      kind,
      name: body.name,
      description: typeof body.description === "string" ? body.description : undefined,
      imageUuid: body.imageUuid,
      l3NetworkUuid: body.l3NetworkUuid,
      cpuNum: body.cpuNum,
      memoryGiB: body.memoryGiB,
      diskGiB: body.diskGiB,
      dataDiskGiB: typeof body.dataDiskGiB === "number" ? body.dataDiskGiB : undefined,
    });
    return NextResponse.json({ service }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
