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
  const body = (await request.json().catch(() => null)) as
    | (Omit<Partial<DeployInput>, "kind"> & {
        kind?: string;
        clusterUuid?: unknown;
        cephPoolUuid?: unknown;
        cephGiB?: unknown;
      })
    | null;
  if (body?.kind === "database") {
    if (
      typeof body.name !== "string" ||
      typeof body.clusterUuid !== "string" ||
      typeof body.cephPoolUuid !== "string" ||
      typeof body.cephGiB !== "number"
    ) {
      return NextResponse.json({ error: "Заполните параметры базы данных" }, { status: 400 });
    }
    try {
      const service = await gate.client.deployDatabase({
        name: body.name,
        description: typeof body.description === "string" ? body.description : undefined,
        clusterUuid: body.clusterUuid,
        cephPoolUuid: body.cephPoolUuid,
        cephGiB: body.cephGiB,
      });
      return NextResponse.json({ service }, { status: 201 });
    } catch (error) {
      return fail(error);
    }
  }
  if (body?.kind === "namespace") {
    if (
      typeof body.name !== "string" ||
      typeof body.clusterUuid !== "string" ||
      typeof body.cpuNum !== "number" ||
      typeof body.memoryGiB !== "number"
    ) {
      return NextResponse.json({ error: "Заполните параметры namespace" }, { status: 400 });
    }
    try {
      const service = await gate.client.deployNamespace({
        name: body.name,
        description: typeof body.description === "string" ? body.description : undefined,
        clusterUuid: body.clusterUuid,
        cpuNum: body.cpuNum,
        memoryGiB: body.memoryGiB,
      });
      return NextResponse.json({ service }, { status: 201 });
    } catch (error) {
      return fail(error);
    }
  }
  if (body?.kind === "ceph") {
    if (typeof body.name !== "string" || typeof body.cephPoolUuid !== "string" || typeof body.cephGiB !== "number") {
      return NextResponse.json({ error: "Заполните параметры места в Ceph" }, { status: 400 });
    }
    try {
      const service = await gate.client.deployCeph({
        name: body.name,
        description: typeof body.description === "string" ? body.description : undefined,
        cephPoolUuid: body.cephPoolUuid,
        cephGiB: body.cephGiB,
      });
      return NextResponse.json({ service }, { status: 201 });
    } catch (error) {
      return fail(error);
    }
  }
  if (!body || (body.kind !== "vm" && body.kind !== "vm-disk")) {
    return NextResponse.json({ error: "Неизвестная услуга" }, { status: 400 });
  }
  const kind: ServiceKind = body.kind === "vm-disk" ? "vm-disk" : "vm";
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
