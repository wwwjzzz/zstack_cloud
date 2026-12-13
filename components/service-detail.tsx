"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
import { ApiError, api } from "@/lib/client-api";
import { engineLabel, formatBytes, formatDate, serviceKindLabel, stateLabel } from "@/lib/format";
import type { VmService } from "@/lib/types";

export function ServiceDetail({ uuid }: { uuid: string }) {
  const router = useRouter();
  const [service, setService] = useState<VmService | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    api<{ service: VmService }>(`/api/services/${uuid}`)
      .then((data) => setService(data.service))
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, [uuid]);

  async function run(action: "start" | "stop" | "delete") {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (action === "delete") {
        await api(`/api/services/${uuid}`, { method: "DELETE" });
        router.replace("/services");
        router.refresh();
        return;
      }
      await api(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      const data = await api<{ service: VmService }>(`/api/services/${uuid}`);
      setService(data.service);
    } catch (caught) {
      if (caught instanceof ApiError && caught.pending) setNotice(caught.message);
      else if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = service ? detailRows(service) : [];

  return (
    <AppFrame>
      <Link href="/services" className="text-sm text-muted hover:text-paper">
        Услуги
      </Link>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-4 text-sm text-tide">
          {notice}
        </p>
      ) : null}
      {!service && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {service ? (
        <article className="card mt-4 p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-ink text-paper">
              <ServiceIcon name={service.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-medium text-paper">{service.name}</h1>
              <p className="mt-0.5 text-sm text-muted">{serviceKindLabel(service.kind)}</p>
            </div>
            <span className={`shrink-0 text-sm ${service.state === "Running" || service.state === "Active" ? "text-sage" : "text-muted"}`}>
              {stateLabel(service.state)}
            </span>
          </div>
          <dl className="mt-4 grid gap-2 border-t border-line pt-4">
            {rows.map((row) => (
              <div key={row.label} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 text-sm">
                <dt className="text-muted">{row.label}</dt>
                <dd className="min-w-0 break-words text-paper">{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {service.kind === "vm" && service.state === "Stopped" ? (
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => void run("start")}>
                Запустить
              </button>
            ) : null}
            {service.kind === "vm" && service.state === "Running" ? (
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => void run("stop")}>
                Остановить
              </button>
            ) : null}
            {confirming ? (
              <>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => void run("delete")}>
                  Удалить
                </button>
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>
                  Отмена
                </button>
              </>
            ) : (
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(true)}>
                Удалить
              </button>
            )}
          </div>
        </article>
      ) : null}
    </AppFrame>
  );
}

function detailRows(service: VmService): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [
    { label: "Создана", value: formatDate(service.createdAt) },
  ];
  if (service.description) rows.push({ label: "Описание", value: service.description });
  if (service.kind === "vm") {
    rows.push(
      { label: "Адрес", value: service.ips[0] ?? "без адреса" },
      { label: "Образ", value: service.imageName || "—" },
      { label: "Сеть", value: service.networkName || "—" },
      { label: "CPU", value: `${service.cpuNum} vCPU` },
      { label: "Память", value: formatBytes(service.memorySize) },
      { label: "Корневой диск", value: formatBytes(service.rootDiskSize ?? 0) },
    );
    if ((service.dataDiskSize ?? 0) > 0) rows.push({ label: "Диск данных", value: formatBytes(service.dataDiskSize ?? 0) });
  }
  if (service.kind === "database") {
    rows.push(
      { label: "Движок", value: engineLabel(service.engine) },
      { label: "Кластер", value: service.clusterName || "—" },
      { label: "Ceph", value: formatBytes(service.diskSize) },
    );
  }
  if (service.kind === "ceph") {
    rows.push(
      { label: "Пул", value: service.poolName || "—" },
      { label: "Размер", value: formatBytes(service.diskSize) },
    );
  }
  if (service.kind === "namespace") {
    rows.push(
      { label: "Кластер", value: service.clusterName || "—" },
      { label: "CPU", value: `${service.cpuNum} vCPU` },
      { label: "Память", value: formatBytes(service.memorySize) },
    );
  }
  return rows;
}
