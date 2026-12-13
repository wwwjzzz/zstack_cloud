import { Suspense } from "react";
import { ServiceDetail } from "@/components/service-detail";

export default function ServicePage({ params }: { params: Promise<{ uuid: string }> }) {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-sm text-muted">Загрузка услуги…</p>}>
      <DetailGate params={params} />
    </Suspense>
  );
}

async function DetailGate({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  return <ServiceDetail uuid={uuid} />;
}
