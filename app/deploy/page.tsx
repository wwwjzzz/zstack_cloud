import { Suspense } from "react";
import { CephForm } from "@/components/ceph-form";
import { DatabaseForm } from "@/components/database-form";
import { DeployForm } from "@/components/deploy-form";
import { NamespaceForm } from "@/components/namespace-form";
import type { ServiceKind } from "@/lib/types";

export default function DeployPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  return (
    <Suspense fallback={<p className="px-10 py-16 text-sm text-muted">Загрузка формы…</p>}>
      <DeployGate searchParams={searchParams} />
    </Suspense>
  );
}

async function DeployGate({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const params = await searchParams;
  if (params.service === "database") return <DatabaseForm />;
  if (params.service === "ceph") return <CephForm />;
  if (params.service === "namespace") return <NamespaceForm />;
  const kind: ServiceKind = params.service === "vm-disk" ? "vm-disk" : "vm";
  return <DeployForm kind={kind} />;
}
