import { NextResponse } from "next/server";
import { clientFromSession, fail } from "@/lib/http";

type Context = { params: Promise<{ uuid: string }> };

export async function GET(_request: Request, context: Context) {
  const gate = await clientFromSession();
  if (!gate.session || !gate.client) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
  }
  const { uuid } = await context.params;
  try {
    const directory = await gate.client.adminDirectory();
    for (const account of directory.accounts) {
      const service = account.services.find((item) => item.uuid === uuid);
      if (service) {
        return NextResponse.json({ service, accountName: account.accountName });
      }
    }
    return NextResponse.json({ error: "Услуга не найдена" }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}
