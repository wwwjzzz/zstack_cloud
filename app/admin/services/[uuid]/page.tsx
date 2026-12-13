import { Suspense } from "react";
import { AdminServiceDetail } from "@/components/admin-service-detail";

export default function AdminServicePage({ params }: { params: Promise<{ uuid: string }> }) {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-sm text-muted">Загрузка услуги…</p>}>
      <DetailGate params={params} />
    </Suspense>
  );
}

async function DetailGate({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  return <AdminServiceDetail uuid={uuid} />;
}
